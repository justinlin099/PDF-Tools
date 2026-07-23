import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import { isAdFreePolicyPath } from "../app/ad-policy.mjs";
import { newerToolNames } from "../app/expanded-tool-locales.mjs";
import {
  canonicalPath,
  DEFAULT_SITE_ORIGIN,
  documentAttributesForPath,
  languageAlternatesFor,
  isIndexablePolicyPath,
  LOCALE_DEFINITIONS,
  localizedCanonicalPaths,
  metaDescription,
  NOINDEX_POLICY_PATHS,
  policyLanguageAlternatesFor,
  sitemapCanonicalPaths,
} from "../app/seo-config.mjs";
import { buildHomeStructuredData, buildToolStructuredData, serializeStructuredData } from "../app/structured-data-helpers.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=relativePath=>readFile(path.join(root,relativePath),"utf8");
const nonBaseLocales=LOCALE_DEFINITIONS.map(definition=>definition.locale).filter(locale=>locale!=="zh"&&locale!=="en");

function propertyName(property){
  if(ts.isIdentifier(property.name)||ts.isStringLiteral(property.name)||ts.isNumericLiteral(property.name))return property.name.text;
  return undefined;
}

function unwrapExpression(expression){
  let current=expression;
  while(ts.isAsExpression(current)||ts.isSatisfiesExpression(current)||ts.isParenthesizedExpression(current))current=current.expression;
  return current;
}

function objectProperty(object,name){
  const value=unwrapExpression(object);
  assert.ok(ts.isObjectLiteralExpression(value),`${name} parent is not an object literal`);
  const property=value.properties.find(candidate=>ts.isPropertyAssignment(candidate)&&propertyName(candidate)===name);
  assert.ok(property&&ts.isPropertyAssignment(property),`missing ${name}`);
  return property.initializer;
}

function variableInitializer(source,name){
  const sourceFile=ts.createSourceFile("source.ts",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  let initializer;
  const visit=node=>{
    if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.name.text===name)initializer=node.initializer;
    if(!initializer)ts.forEachChild(node,visit);
  };
  visit(sourceFile);
  assert.ok(initializer,`missing variable ${name}`);
  return initializer;
}

function literalText(expression,label){
  assert.ok(ts.isStringLiteral(expression)||ts.isNoSubstitutionTemplateLiteral(expression),`${label} is not a string literal`);
  assert.ok(expression.text.trim().length>1,`${label} is empty`);
  return expression.text;
}

function stringPropertyMap(object){
  const value=unwrapExpression(object);
  assert.ok(ts.isObjectLiteralExpression(value));
  return Object.fromEntries(value.properties.filter(ts.isPropertyAssignment).map(property=>[propertyName(property),literalText(property.initializer,propertyName(property)||"property")]));
}

function assertStringArray(expression,minLength,label){
  assert.ok(ts.isArrayLiteralExpression(expression),`${label} is not an array`);
  assert.ok(expression.elements.length>=minLength,`${label} needs at least ${minLength} entries`);
  for(const [index,item] of expression.elements.entries())literalText(item,`${label}[${index}]`);
}

const toolsSource=await read("app/tools-data.ts");
const toolsInitializer=variableInitializer(toolsSource,"tools");
assert.ok(ts.isArrayLiteralExpression(toolsInitializer));
const toolRecords=toolsInitializer.elements.map((element,index)=>{
  assert.ok(ts.isObjectLiteralExpression(element),`tool ${index} is not an object`);
  return {slug:literalText(objectProperty(element,"slug"),`tool ${index} slug`),node:element};
});
const toolSlugs=toolRecords.map(record=>record.slug);

test("the static route matrix covers 23 tools in all 24 locales",async()=>{
  assert.equal(LOCALE_DEFINITIONS.length,24);
  assert.equal(toolSlugs.length,23);
  assert.equal(new Set(toolSlugs).size,23);
  const i18nSource=await read("app/i18n.ts");
  const localeDeclaration=i18nSource.match(/export type Locale\s*=\s*([^;]+);/);
  assert.ok(localeDeclaration,"Locale union is missing");
  const declaredLocales=[...localeDeclaration[1].matchAll(/"([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(declaredLocales.sort(),LOCALE_DEFINITIONS.map(definition=>definition.locale).sort());
  for(const definition of LOCALE_DEFINITIONS){
    const homePath=definition.segment?`app/${definition.segment}/page.tsx`:"app/page.tsx";
    const toolPath=definition.segment?`app/${definition.segment}/[tool]/page.tsx`:"app/[tool]/page.tsx";
    await Promise.all([access(path.join(root,homePath)),access(path.join(root,toolPath))]);
    const [homeSource,toolSource]=await Promise.all([read(homePath),read(toolPath)]);
    assert.match(homeSource,new RegExp(`localizedHomeMetadata\\(\"${definition.locale.replace("-","\\-")}\"\\)`));
    assert.match(toolSource,/dynamicParams\s*=\s*false/);
    assert.match(toolSource,/generateStaticParams\s*=\s*localizedToolParams/);
    assert.match(toolSource,new RegExp(`localizedToolMetadata\\(\"${definition.locale.replace("-","\\-")}\"`));
  }
});

test("every localized home and tool has one unique trailing-slash canonical",()=>{
  const paths=localizedCanonicalPaths(toolSlugs);
  assert.equal(paths.length,24*(23+1));
  assert.equal(new Set(paths).size,paths.length);
  for(const route of paths)assert.match(route,/^\/.+\/$|^\/$/);
  for(const definition of LOCALE_DEFINITIONS){
    for(const slug of toolSlugs){
      const route=canonicalPath(definition.locale,slug);
      assert.ok(paths.includes(route));
    }
  }
});

test("every tool canonical exposes all hreflang values and an English x-default",()=>{
  for(const slug of toolSlugs){
    const alternates=languageAlternatesFor(slug);
    assert.equal(Object.keys(alternates).length,25);
    assert.equal(alternates["x-default"],canonicalPath("en",slug));
    for(const definition of LOCALE_DEFINITIONS)assert.equal(alternates[definition.hreflang],canonicalPath(definition.locale,slug));
  }
});

test("sitemap includes localized indexable routes but excludes noindex policies",()=>{
  const paths=sitemapCanonicalPaths(toolSlugs);
  assert.equal(paths.length,24*(23+1)+2);
  assert.equal(new Set(paths).size,paths.length);
  assert.ok(paths.includes("/advertising/"));
  assert.ok(paths.includes("/en/advertising/"));
  assert.deepEqual(policyLanguageAlternatesFor("advertising"),{"zh-Hant":"/advertising/",en:"/en/advertising/","x-default":"/en/advertising/"});
  for(const policy of NOINDEX_POLICY_PATHS)assert.equal(paths.some(route=>route.endsWith(`/${policy}/`)),false);
});

test("each base-language tool contains a complete SEO tutorial and FAQ",()=>{
  const names={zh:[],en:[]};
  for(const {slug,node} of toolRecords){
    const copy=objectProperty(node,"copy");
    for(const locale of ["zh","en"]){
      const localized=objectProperty(copy,locale);
      for(const field of ["name","title","short","description"]){
        const value=literalText(objectProperty(localized,field),`${slug}/${locale}/${field}`);
        if(field==="name")names[locale].push(value);
      }
      assertStringArray(objectProperty(localized,"steps"),3,`${slug}/${locale}/steps`);
      assertStringArray(objectProperty(localized,"tips"),3,`${slug}/${locale}/tips`);
      const faq=objectProperty(localized,"faq");
      assert.ok(ts.isArrayLiteralExpression(faq)&&faq.elements.length>=2,`${slug}/${locale}/faq needs at least two entries`);
      for(const item of faq.elements){
        assert.ok(ts.isObjectLiteralExpression(item));
        literalText(objectProperty(item,"q"),`${slug}/${locale}/faq/q`);
        literalText(objectProperty(item,"a"),`${slug}/${locale}/faq/a`);
      }
    }
  }
  for(const locale of ["zh","en"])assert.equal(new Set(names[locale]).size,toolSlugs.length,`${locale} has duplicate tool metadata titles`);
});

test("every generated locale has tutorial steps, tips, and FAQ copy",async()=>{
  const seoPhrases=variableInitializer(toolsSource,"seoPhrases");
  for(const locale of nonBaseLocales){
    const localized=objectProperty(seoPhrases,locale);
    for(const field of ["title","short","description"]){
      const formatter=objectProperty(localized,field);
      assert.ok(ts.isArrowFunction(formatter),`${locale}/${field} must be a localized formatter`);
    }
    assertStringArray(objectProperty(localized,"steps"),3,`${locale}/steps`);
    assertStringArray(objectProperty(localized,"tips"),3,`${locale}/tips`);
    const faq=objectProperty(localized,"faq");
    assert.ok(ts.isArrayLiteralExpression(faq)&&faq.elements.length>=2,`${locale}/faq needs at least two entries`);
  }
  const siteSource=await read("app/site-components.tsx");
  assert.match(siteSource,/<article className="guide">/);
  assert.match(siteSource,/c\.steps\.map/);
  assert.match(siteSource,/c\.tips\.map/);
  assert.match(siteSource,/c\.faq\.map/);
});

test("every non-base locale names all 23 tools for unique localized metadata",()=>{
  const localizedNames=variableInitializer(toolsSource,"localizedNames");
  for(const locale of nonBaseLocales){
    const legacyNames=objectProperty(localizedNames,locale);
    const legacyMap=stringPropertyMap(legacyNames);
    const expandedMap=newerToolNames[locale]||{};
    const names=toolSlugs.map(slug=>{
      const name=legacyMap[slug]||expandedMap[slug];
      assert.ok(name,`${locale} is missing the localized name for ${slug}`);
      return name;
    });
    assert.equal(new Set(names).size,toolSlugs.length,`${locale} has duplicate localized tool metadata titles`);
  }
});

test("every localized homepage supplies its own metadata title and description copy",async()=>{
  const i18nSource=await read("app/i18n.ts");
  const baseUi=variableInitializer(i18nSource,"baseUi");
  const extraUi=variableInitializer(i18nSource,"extraUi");
  for(const definition of LOCALE_DEFINITIONS){
    const localized=objectProperty(definition.locale==="zh"||definition.locale==="en"?baseUi:extraUi,definition.locale);
    for(const field of ["heroA","heroB","heroText"])literalText(objectProperty(localized,field),`${definition.locale}/${field}`);
  }
  const metadataSource=await read("app/localized-route.tsx");
  assert.match(metadataSource,/title=`\$\{t\.brand\} \| \$\{t\.heroA\} \$\{t\.heroB\}`/);
  assert.match(metadataSource,/description=metaDescription\(t\.heroText\)/);
  assert.match(metadataSource,/title=`\$\{c\.name\} \| \$\{siteName\}`/);
  assert.match(metadataSource,/description=metaDescription\(c\.description\)/);
});

test("structured data contains SoftwareApplication, HowTo, and FAQPage",()=>{
  const copy={name:"PDF to JPG",title:"Convert PDF to JPG",description:"Local PDF conversion",steps:["Choose a PDF","Pick quality","Download"],faq:[{q:"Uploaded?",a:"No."},{q:"Free?",a:"Yes."}]};
  const url="https://pdf.justinl.in/en/pdf-to-jpg/";
  const graph=buildToolStructuredData({url,siteName:"Just PDF Tools",language:"en",copy});
  assert.deepEqual(graph.map(item=>item["@type"]),["SoftwareApplication","HowTo","FAQPage"]);
  assert.equal(graph[0].inLanguage,"en");
  assert.equal(graph[1].step.length,3);
  assert.equal(graph[1].step[0].url,`${url}#step-1`);
  assert.equal(graph[2].mainEntity.length,2);
  const serialized=serializeStructuredData(graph);
  assert.equal(JSON.parse(serialized)["@context"],"https://schema.org");
  assert.equal(buildHomeStructuredData({url:"https://pdf.justinl.in/en/",siteName:"Just PDF Tools",language:"en",description:"PDF tools"})[0]["@type"],"WebSite");
});

test("Open Graph, Twitter, canonical, and production origin are explicit",async()=>{
  const [layoutSource,metadataSource,structuredSource,sitemapSource,robotsSource]=await Promise.all([
    read("app/layout.tsx"),read("app/localized-route.tsx"),read("app/structured-data.tsx"),read("app/sitemap.ts"),read("app/robots.ts"),
  ]);
  assert.equal(DEFAULT_SITE_ORIGIN,"https://pdf.justinl.in");
  for(const source of [layoutSource,metadataSource,structuredSource,sitemapSource,robotsSource])assert.doesNotMatch(source,/example\.github\.io|example\.com/);
  assert.match(metadataSource,/canonicalPath/);
  assert.match(metadataSource,/metaDescription/);
  assert.match(metadataSource,/alternateLocale/);
  assert.match(metadataSource,/images:\[/);
  assert.match(metadataSource,/twitter:/);
  assert.match(structuredSource,/canonicalPath/);
  assert.match(sitemapSource,/sitemapCanonicalPaths/);
});

test("metadata descriptions are normalized and capped without changing article copy",()=>{
  assert.equal(metaDescription("  Local   browser processing.  "),"Local browser processing.");
  const description=metaDescription("Local PDF processing ".repeat(20));
  assert.ok(description.length<=160);
  assert.match(description,/…$/);
});

test("locale document attributes, RTL, and Noto Sans mappings cover every locale",async()=>{
  assert.equal(new Set(LOCALE_DEFINITIONS.map(definition=>definition.htmlLang)).size,24);
  assert.equal(new Set(LOCALE_DEFINITIONS.map(definition=>definition.ogLocale)).size,24);
  for(const definition of LOCALE_DEFINITIONS){
    assert.match(definition.font,/^Noto Sans(?: |$)/);
    const route=definition.segment?`/${definition.segment}/merge-pdf/`:"/merge-pdf/";
    assert.deepEqual(documentAttributesForPath(route),{lang:definition.htmlLang,dir:definition.direction});
    assert.equal(definition.direction,definition.locale==="ur"?"rtl":"ltr");
  }
  const [layoutSource,documentSource,fontSource,siteSource]=await Promise.all([read("app/layout.tsx"),read("app/locale-document-attributes.tsx"),read("app/locale-font.tsx"),read("app/site-components.tsx")]);
  assert.match(layoutSource,/LocaleDocumentAttributes/);
  assert.match(layoutSource,/suppressHydrationWarning/);
  assert.match(documentSource,/document\.documentElement\.lang/);
  assert.match(documentSource,/document\.documentElement\.dir/);
  assert.match(fontSource,/localeMeta\[locale\]\.font/);
  assert.match(siteSource,/lang=\{localeMeta\[locale\]\.htmlLang\}/);
  assert.match(siteSource,/dir=\{localeDirection\(locale\)\}/);
});

test("privacy and terms are noindex, omitted from ads, and omitted from sitemap",async()=>{
  assert.equal(isIndexablePolicyPath("advertising"),true);
  assert.equal(isIndexablePolicyPath("privacy"),false);
  assert.equal(isIndexablePolicyPath("terms"),false);
  for(const pathName of ["/privacy/","/en/privacy/","/terms/","/en/terms/","/repo/en/terms/"])assert.equal(isAdFreePolicyPath(pathName),true);
  for(const pathName of ["/","/advertising/","/en/pdf-to-jpg/"])assert.equal(isAdFreePolicyPath(pathName),false);
  const [legalSource,adsenseSource,rewardedSource,sitemapSource]=await Promise.all([read("app/legal-metadata.ts"),read("app/adsense-bootstrap.tsx"),read("app/rewarded-ads-bootstrap.tsx"),read("app/sitemap.ts")]);
  assert.match(legalSource,/isIndexable=isIndexablePolicyPath\(kind\)/);
  assert.match(legalSource,/robots:\{index:isIndexable,follow:true\}/);
  assert.match(adsenseSource,/isAdFreePolicyPath\(pathname\)/);
  assert.match(rewardedSource,/isAdFreePolicyPath\(pathname\)/);
  assert.doesNotMatch(adsenseSource,/from "next\/script"/);
  assert.doesNotMatch(rewardedSource,/from "next\/script"/);
  assert.match(adsenseSource,/document\.createElement\("script"\)/);
  assert.match(rewardedSource,/document\.createElement\("script"\)/);
  assert.match(sitemapSource,/INDEXABLE_POLICY_PATHS/);
  assert.doesNotMatch(sitemapSource,/\["privacy","advertising","terms"\]/);
});

test("tool-count labels use a placeholder instead of the obsolete hardcoded count",async()=>{
  const i18nSource=await read("app/i18n.ts");
  const labels=[...i18nSource.matchAll(/allTools\s*:\s*"([^"]+)"/g)].map(match=>match[1]);
  assert.equal(labels.length,24);
  for(const label of labels){
    assert.match(label,/\{count\}/);
    assert.doesNotMatch(label,/\p{Number}/u);
  }
  const siteSource=await read("app/site-components.tsx");
  assert.match(siteSource,/\.replace\("\{count\}",localizedToolCount\)/);
});

test("homepage tool numbers stay two digits without producing 010",async()=>{
  const siteSource=await read("app/site-components.tsx");
  assert.match(siteSource,/String\(i\+1\)\.padStart\(2,"0"\)/);
  assert.doesNotMatch(siteSource,/>0\{i\+1\}</);
});
