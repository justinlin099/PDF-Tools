"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "./i18n";
import { ui } from "./i18n";
import { outputName } from "./pdf-extra-helpers.mjs";
import { PDF_RESOURCE_FAILURES, PDF_TASKS, PdfResourceError, assertPdfOutputBudget, assertPdfPageBudget, getPdfTaskLimits, validatePdfTaskFile } from "./pdf-resource-helpers.mjs";
import { pdfMessage } from "./pdf-specialized-locales.mjs";
import { formatBytes } from "./processing-helpers.mjs";

type FormValue = {
  name: string;
  type: "text" | "checkbox" | "dropdown" | "radio" | "option" | "button" | "signature" | "unknown";
  value: string;
  checked: boolean;
  options: string[];
  readOnly: boolean;
};

function download(data: Uint8Array | string, type: string, name: string) {
  const part: BlobPart = typeof data === "string" ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([part], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const deviceMemory = () => typeof navigator !== "undefined" && "deviceMemory" in navigator ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 4 : 4;

export default function PdfFormWorkbench({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const m = (key: string, values?: Record<string, string | number>) => pdfMessage(locale, key, values);
  const inputRef = useRef<HTMLInputElement>(null);
  const sourceBytes = useRef<ArrayBuffer | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<FormValue[]>([]);
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => { sourceBytes.current = null; }, []);

  const inspect = async (next: File | null) => {
    if (busy) return;
    setFile(null);
    setFields([]);
    setStatus("");
    setError("");
    sourceBytes.current = null;
    if (!next) return;
    let limits: ReturnType<typeof getPdfTaskLimits>;
    try {
      limits = validatePdfTaskFile(next, PDF_TASKS.form, deviceMemory());
    } catch (reason) {
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.fileTooLarge ? m("fileTooLarge", { size: formatBytes(reason.limit ?? 0) }) : m("openPdfError"));
      return;
    }
    setBusy(true);
    try {
      const pdfLib = await import("pdf-lib");
      const bytes = await next.arrayBuffer();
      const document = await pdfLib.PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.form, deviceMemory());
      const form = document.getForm();
      const sourceFields = form.getFields();
      if (sourceFields.length > limits.maxPages * 5) throw new Error("field-limit");
      const values: FormValue[] = sourceFields.map(field => {
        const base = { name: field.getName(), value: "", checked: false, options: [] as string[], readOnly: field.isReadOnly() };
        if (field instanceof pdfLib.PDFTextField) return { ...base, type: "text" as const, value: field.getText() ?? "" };
        if (field instanceof pdfLib.PDFCheckBox) return { ...base, type: "checkbox" as const, checked: field.isChecked() };
        if (field instanceof pdfLib.PDFDropdown) return { ...base, type: "dropdown" as const, value: field.getSelected()[0] ?? "", options: field.getOptions() };
        if (field instanceof pdfLib.PDFRadioGroup) return { ...base, type: "radio" as const, value: field.getSelected() ?? "", options: field.getOptions() };
        if (field instanceof pdfLib.PDFOptionList) return { ...base, type: "option" as const, value: field.getSelected()[0] ?? "", options: field.getOptions() };
        if (field instanceof pdfLib.PDFButton) return { ...base, type: "button" as const };
        if (field instanceof pdfLib.PDFSignature) return { ...base, type: "signature" as const };
        return { ...base, type: "unknown" as const };
      });
      sourceBytes.current = bytes;
      setFile(next);
      setFields(values);
    } catch (reason) {
      console.error(reason);
      setError(reason instanceof PdfResourceError && reason.code === PDF_RESOURCE_FAILURES.pageLimit ? m("pageLimit", { count: reason.limit ?? limits.maxPages }) : reason instanceof Error && reason.message === "field-limit" ? m("processFailed") : m("openPdfError"));
    } finally {
      setBusy(false);
    }
  };

  const update = (index: number, value: Partial<FormValue>) => setFields(current => current.map((field, fieldIndex) => fieldIndex === index ? { ...field, ...value } : field));

  const exportFields = () => {
    if (!file) return;
    download(JSON.stringify({ source: file.name, fields: fields.map(field => ({ name: field.name, type: field.type, value: field.type === "checkbox" ? field.checked : field.value, readOnly: field.readOnly })) }, null, 2), "application/json;charset=utf-8", outputName(file.name, "form-fields", "json"));
  };

  const save = async () => {
    const bytes = sourceBytes.current;
    if (!file || !bytes) return;
    setBusy(true);
    setError("");
    setStatus(t.working);
    try {
      const limits = validatePdfTaskFile(file, PDF_TASKS.form, deviceMemory());
      const pdfLib = await import("pdf-lib");
      const document = await pdfLib.PDFDocument.load(bytes.slice(0), { updateMetadata: false });
      assertPdfPageBudget(document.getPageCount(), PDF_TASKS.form, deviceMemory());
      const form = document.getForm();
      try { form.deleteXFA(); } catch { /* AcroForm-only PDFs do not contain XFA. */ }
      for (const item of fields) {
        if (item.readOnly || item.type === "button" || item.type === "signature" || item.type === "unknown") continue;
        const field = form.getFieldMaybe(item.name);
        if (!field) continue;
        if (item.type === "text" && field instanceof pdfLib.PDFTextField) field.setText(item.value);
        else if (item.type === "checkbox" && field instanceof pdfLib.PDFCheckBox) { if (item.checked) field.check(); else field.uncheck(); }
        else if (item.type === "dropdown" && field instanceof pdfLib.PDFDropdown) { if (item.value) field.select(item.value); else field.clear(); }
        else if (item.type === "radio" && field instanceof pdfLib.PDFRadioGroup && item.value) field.select(item.value);
        else if (item.type === "option" && field instanceof pdfLib.PDFOptionList) { if (item.value) field.select(item.value); else field.clear(); }
      }
      form.updateFieldAppearances();
      if (flatten) form.flatten();
      const output = await document.save({ useObjectStreams: true, objectsPerTick: 32 });
      assertPdfOutputBudget(output.byteLength, limits);
      download(output, "application/pdf", outputName(file.name, flatten ? "filled-flattened" : "filled"));
      setStatus(t.ready);
    } catch (reason) {
      console.error(reason);
      setStatus("");
      setError(m("processFailed"));
    } finally {
      setBusy(false);
    }
  };

  const fieldLabels: Record<FormValue["type"], string> = {
    text: m("formText"), checkbox: m("formCheckbox"), dropdown: m("formDropdown"), radio: m("formRadio"),
    option: m("formOption"), button: m("formButton"), signature: m("formSignature"), unknown: m("formUnknown"),
  };

  return <div className="workbench pdf-form-workbench">
    <div className="dropzone" role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) inputRef.current?.click(); }} onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }}>
      <input ref={inputRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => { void inspect(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>
      <span className="pdf-extra-icon" aria-hidden="true">FORM</span>
      <strong>{file ? file.name : m("formChoose")}</strong>
      <small>{file ? m("formFields", { count: fields.length }) : m("formPrivacy")}</small>
    </div>

    {file && fields.length === 0 && <p className="form-empty">{m("formNoFields")}</p>}
    {fields.length > 0 && <div className="pdf-form-fields">{fields.map((field, index) => <label key={`${field.name}-${index}`} className={`pdf-form-field pdf-form-field--${field.type}`}>
      <span><b>{field.name}</b><small>{fieldLabels[field.type]}{field.readOnly ? ` · ${m("formReadOnly")}` : ""}</small></span>
      {field.type === "checkbox" ? <input type="checkbox" checked={field.checked} disabled={field.readOnly} onChange={event => update(index, { checked: event.target.checked })}/>
        : field.type === "dropdown" || field.type === "radio" || field.type === "option" ? <select value={field.value} disabled={field.readOnly} onChange={event => update(index, { value: event.target.value })}><option value="">—</option>{field.options.map(option => <option value={option} key={option}>{option}</option>)}</select>
          : field.type === "text" ? <input value={field.value} maxLength={50000} disabled={field.readOnly} onChange={event => update(index, { value: event.target.value })}/>
            : <em>{field.type === "signature" ? m("formSignatureNote") : m("formNotEditable")}</em>}
    </label>)}</div>}

    {file && <label className="pdf-extra-check"><input type="checkbox" checked={flatten} onChange={event => setFlatten(event.target.checked)}/><span>{m("formFlatten")}</span></label>}
    {file && <div className="form-actions"><button type="button" className="run-button" disabled={busy || fields.length === 0} onClick={() => void save()}>{busy ? t.working : m("formSave")}</button><button type="button" className="secondary-action" disabled={busy} onClick={exportFields}>{m("formExport")}</button></div>}
    {error && <p className="status status--error" role="alert">{error}</p>}
    {status && <p className="status status--success" aria-live="polite">{status}</p>}
  </div>;
}
