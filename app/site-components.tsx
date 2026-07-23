import Link from "next/link";
import type { Locale } from "./i18n";
import { hrefFor, ui } from "./i18n";
import { getToolCopy, tools, type ToolInfo } from "./tools-data";
import { localeDirection, localeMeta, locales } from "./locale-config";
import { StructuredData } from "./structured-data";
import MotionLayer from "./motion-layer";
import ToolWorkbench from "./tool-workbench";
import ToolIconMark from "./tool-icon-mark";
import AdBlockNotice from "./adblock-notice";
import LocaleFont from "./locale-font";
import AdSenseUnit from "./adsense-unit";
import { ADSENSE_SLOTS } from "./adsense-config";

function AmbientBackdrop(){
  return <div className="ambient-backdrop" aria-hidden="true"><i/><i/><i/></div>;
}

function LogoMark(){
  return <span className="brand-mark" aria-hidden="true"><i className="logo-sheet"><b className="logo-j">J</b><small className="logo-pdf">PDF</small></i></span>;
}

const toolModes = [
  ["pdf-to-jpg","jpg-to-pdf"], ["pdf-to-png","png-to-pdf"],
  ["pdf-to-webp","webp-to-pdf"], ["merge-pdf","split-pdf"],
  ["protect-pdf","unlock-pdf"], ["compress-pdf","watermark-pdf"],
  ["image-to-pdf","pdf-to-jpg","pdf-to-png"],
  ["organize-pdf","rotate-pdf"],
  ["pdf-metadata-editor","pdf-to-text","ocr-pdf"],
  ["pdf-page-screenshot","pdf-to-png"],
  ["pdf-form-tools","sign-pdf"],
  ["pdf-qr-barcode","watermark-pdf"],
  ["compare-pdf","organize-pdf"],
];
const relatedTools: Record<string,string[]> = {
  "pdf-to-jpg":["pdf-to-png","pdf-to-webp"], "jpg-to-pdf":["png-to-pdf","webp-to-pdf"],
  "pdf-to-png":["pdf-to-jpg","pdf-to-webp"], "png-to-pdf":["jpg-to-pdf","webp-to-pdf"],
  "pdf-to-webp":["pdf-to-jpg","pdf-to-png"], "webp-to-pdf":["jpg-to-pdf","png-to-pdf"],
  "merge-pdf":["compress-pdf","protect-pdf"], "split-pdf":["compress-pdf","watermark-pdf"],
  "protect-pdf":["watermark-pdf","compress-pdf"], "unlock-pdf":["compress-pdf","merge-pdf"],
  "compress-pdf":["merge-pdf","split-pdf"], "watermark-pdf":["protect-pdf","merge-pdf"],
  "image-to-pdf":["pdf-to-jpg","pdf-to-png","pdf-to-webp"],
  "organize-pdf":["rotate-pdf","split-pdf","merge-pdf"],
  "compare-pdf":["organize-pdf","pdf-to-text","pdf-page-screenshot"],
  "pdf-form-tools":["sign-pdf","organize-pdf","protect-pdf"],
  "sign-pdf":["pdf-form-tools","watermark-pdf","protect-pdf"],
  "pdf-qr-barcode":["watermark-pdf","sign-pdf","organize-pdf"],
  "ocr-pdf":["pdf-to-text","pdf-to-png","pdf-page-screenshot"],
  "rotate-pdf":["organize-pdf","split-pdf","merge-pdf"],
  "pdf-metadata-editor":["pdf-to-text","organize-pdf","protect-pdf"],
  "pdf-to-text":["ocr-pdf","pdf-metadata-editor","compare-pdf"],
  "pdf-page-screenshot":["pdf-to-png","pdf-to-jpg","ocr-pdf"],
};

function AdSlot({locale,format,slot}:{locale:Locale;format:"leaderboard"|"rectangle";slot:string}){
  const isFooter=slot.endsWith("-footer");
  const consentReady=process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY==="true";
  const adSlotId=slot==="top-bar"?ADSENSE_SLOTS.header:slot==="article-mid"?ADSENSE_SLOTS.article:isFooter?ADSENSE_SLOTS.footer:ADSENSE_SLOTS.content;
  return (
    <aside className={`ad-slot ad-slot--${format}${isFooter?" ad-slot--footer":""}${consentReady?" ad-slot--live":""}`} style={isFooter?{marginTop:20,marginBottom:28}:undefined} data-ad-slot={slot} aria-label={locale==="zh"?"廣告":"Advertisement"}>
      {consentReady?<AdSenseUnit slot={adSlotId} format={format==="leaderboard"?"horizontal":"rectangle"}/>:<div className="ad-placeholder"><span>{locale==="zh"?"廣告":"Advertisement"}</span><small>{format==="leaderboard"?"970 × 90":"336 × 280"}</small></div>}
      {slot==="top-bar"&&<AdBlockNotice locale={locale}/>}
    </aside>
  );
}

export function Header({locale,tool,path=""}:{locale:Locale;tool?:ToolInfo;path?:string}){
  const t=ui[locale];
  const localizedToolCount=new Intl.NumberFormat(localeMeta[locale].htmlLang).format(tools.length);
  const allToolsLabel=t.allTools.replace("{count}",localizedToolCount);
  const modes=tool?(toolModes.find(group=>group.includes(tool.slug))||[tool.slug]).flatMap(slug=>{const match=tools.find(candidate=>candidate.slug===slug);return match?[match]:[]}):[];
  const related=tool?(relatedTools[tool.slug]||[]).flatMap(slug=>{const match=tools.find(candidate=>candidate.slug===slug);return match?[match]:[]}):[];
  return (
    <header className={`site-header${tool?" site-header--tool":""}`}>
      <Link className="brand" href={hrefFor(locale)}><LogoMark/><span>{t.brand}</span></Link>
      {tool?<nav className="tool-nav">
        <div className="tool-mode-switch" aria-label={locale==="zh"?"切換工具模式":"Switch tool mode"}>{modes.map(mode=>mode.slug===tool.slug?<span className="active" aria-current="page" key={mode.slug}>{getToolCopy(mode,locale).name}</span>:<Link href={hrefFor(locale,mode.slug)} key={mode.slug}>{getToolCopy(mode,locale).name}</Link>)}</div>
        <div className="tool-related-links">{related.map(item=><Link href={hrefFor(locale,item.slug)} key={item.slug}>{getToolCopy(item,locale).name}</Link>)}</div>
        <a className="more-tools" href="#more-tools">{t.moreTools}</a><LanguageMenu locale={locale} path={tool.slug}/>
      </nav>:<nav><Link href={hrefFor(locale,"#tools")}>{allToolsLabel}</Link><LanguageMenu locale={locale} path={path}/></nav>}
    </header>
  );
}

function LanguageMenu({locale,path=""}:{locale:Locale;path?:string}){return <details className="language-menu"><summary className="lang" aria-label={`Language: ${ui[locale].lang}`} title={ui[locale].lang}><span className="globe-icon" aria-hidden="true"/></summary><div>{locales.map(item=><Link href={hrefFor(item,path)} hrefLang={localeMeta[item].hreflang} lang={localeMeta[item].htmlLang} dir={localeDirection(item)} aria-current={item===locale?"page":undefined} key={item}>{localeMeta[item].label}</Link>)}</div></details>}

export function HomeView({locale}:{locale:Locale}){
  const t=ui[locale];
  return (
    <main className="liquid-site" lang={localeMeta[locale].htmlLang} dir={localeDirection(locale)}>
      <LocaleFont locale={locale}/><StructuredData locale={locale}/><AmbientBackdrop/><MotionLayer/><Header locale={locale}/>
      <AdSlot locale={locale} format="leaderboard" slot="top-bar"/>
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow"><i/>{t.eyebrow}</span><h1>{t.heroA}<br/><em>{t.heroB}</em></h1><p>{t.heroText}</p><a className="primary-link" href="#tools">{t.choose}<span>↓</span></a></div>
        <div className="hero-visual" aria-hidden="true"><div className="paper paper-back"><span>PNG</span></div><div className="paper paper-main"><b>PDF</b><div className="paper-lines"><i/><i/><i/></div><small>PRIVATE<br/>&amp; LOCAL</small></div><div className="privacy-pill">{locale==="zh"?"檔案不離開裝置":"Files stay local"}<span>✓</span></div></div>
      </section>
      <AdSlot locale={locale} format="leaderboard" slot="home-top"/>
      <section className="tools-section" id="tools">
        <div className="section-heading"><div><span className="kicker">{t.all}</span><h2>{t.what}</h2></div><p>{t.hint}</p></div>
        <div className="tool-grid">{tools.map((tool,i)=>{const c=getToolCopy(tool,locale);return <Link href={hrefFor(locale,tool.slug)} className={`tool-card tone-${tool.tone}`} key={tool.slug}><div className="tool-card-top"><ToolIconMark tool={tool}/><span className="arrow">↗</span></div><div><span className="tool-number">{String(i+1).padStart(2,"0")}</span><h3>{c.name}</h3><p>{c.short}</p></div></Link>})}</div>
      </section>
      <section className="trust-strip"><div><b>0</b><span>{t.noUpload}</span></div><div><b>100%</b><span>{t.local}</span></div><div><b>{tools.length}</b><span>{t.useful}</span></div></section>
      <section className="home-copy"><span className="kicker">{t.why}</span><h2>{t.privacyTitle}</h2><div className="feature-row"><article><span>01</span><h3>{t.privacy}</h3><p>{t.privacyText}</p></article><article><span>02</span><h3>{t.free}</h3><p>{t.freeText}</p></article><article><span>03</span><h3>{t.device}</h3><p>{t.deviceText}</p></article></div></section>
      <AdSlot locale={locale} format="leaderboard" slot="home-footer"/>
      <Footer locale={locale}/>
    </main>
  );
}

export function ToolView({tool,locale}:{tool:ToolInfo;locale:Locale}){
  const t=ui[locale],c=getToolCopy(tool,locale);
  return (
    <main className="liquid-site" lang={localeMeta[locale].htmlLang} dir={localeDirection(locale)}>
      <LocaleFont locale={locale}/><StructuredData locale={locale} tool={tool}/><AmbientBackdrop/><MotionLayer/><Header locale={locale} tool={tool}/>
      <AdSlot locale={locale} format="leaderboard" slot="top-bar"/>
      <section className={`tool-hero tone-${tool.tone}`}>
        <div className="tool-hero-copy"><Link className="breadcrumb" href={hrefFor(locale,"#tools")}>← {t.back}</Link><span className="eyebrow tool-privacy-badge" aria-label={`${t.privateBadge}。${t.privateNote}`}><i/><span className="privacy-rotator" aria-hidden="true"><span>{t.privateBadge}</span><span>{t.privateNote}</span></span></span><h1>{c.title}</h1><p>{c.description}</p></div>
        <ToolWorkbench tool={tool} locale={locale}/>
      </section>
      <AdSlot locale={locale} format="leaderboard" slot="tool-top"/>
      <article className="guide">
        <div className="guide-grid"><section><span className="article-no">01</span><h3>{t.how}</h3><ol>{c.steps.map((x,index)=><li id={`step-${index+1}`} key={x}>{x}</li>)}</ol></section><section><span className="article-no">02</span><h3>{t.tips}</h3><ul>{c.tips.map(x=><li key={x}>{x}</li>)}</ul></section></div>
        <AdSlot locale={locale} format="rectangle" slot="article-mid"/>
        <section className="faq"><span className="article-no">03</span><h3>{t.faq}</h3>{c.faq.map(x=><details key={x.q}><summary>{x.q}<span>＋</span></summary><p>{x.a}</p></details>)}</section>
      </article>
      <section className="related"><span className="kicker" id="more-tools">{t.all}</span><h2>{t.what}</h2><div>{tools.filter(x=>x.slug!==tool.slug).map(x=><Link href={hrefFor(locale,x.slug)} className={`tone-${x.tone}`} key={x.slug}><span className="related-icon-wrap"><ToolIconMark tool={x}/></span>{getToolCopy(x,locale).name}<b>↗</b></Link>)}</div></section>
      <AdSlot locale={locale} format="leaderboard" slot="tool-footer"/>
      <Footer locale={locale}/>
    </main>
  );
}

export function Footer({locale}:{locale:Locale}){
  const t=ui[locale];
  const legalLocale:Locale=locale==="zh"?"zh":"en";
  return <footer><Link className="brand" href={hrefFor(locale)}><LogoMark/><span>{t.brand}</span></Link><p>{t.footer}</p><nav className="footer-legal" aria-label={locale==="zh"?"網站政策":"Site policies"}><a href={hrefFor(legalLocale,"privacy")}>{locale==="zh"?"隱私權":"Privacy"}</a><Link href={hrefFor(legalLocale,"advertising")}>{locale==="zh"?"廣告聲明":"Advertising"}</Link><Link href={hrefFor(legalLocale,"terms")}>{locale==="zh"?"使用條款":"Terms"}</Link></nav><a className="developer-link" href="https://github.com/JustinLin099" target="_blank" rel="noreferrer"><span>{locale==="zh"?"開發者":"Developer"}</span><b>JustinLin099 ↗</b></a><small>© {new Date().getFullYear()} {t.brand}</small></footer>;
}
