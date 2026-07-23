import Link from "next/link";
type LegalLocale = "zh" | "en";
import { hrefFor } from "./i18n";
import { Footer, Header } from "./site-components";
import LocaleFont from "./locale-font";
import { localeMeta } from "./locale-config";

type LegalKind = "privacy" | "advertising" | "terms";

const updated = { zh: "2026 年 7 月 21 日", en: "July 21, 2026" } as const;

function PrivacyContent({ locale }: { locale: LegalLocale }) {
  if (locale === "en") return <>
    <p className="legal-lead">This policy explains what Just PDF Tools processes when you use the site, including when Google advertising and rewarded ads are enabled.</p>
    <h2>1. Files you process</h2><p>PDFs and images selected in the tools are processed locally by code running in your browser. The site does not upload their contents to an application server. Closing or refreshing the page clears files held in the page&apos;s working memory; downloaded results remain on your device according to your browser settings.</p>
    <h2>2. Technical and hosting data</h2><p>The site is delivered through GitHub Pages. Like most hosting services, GitHub may receive network data such as your IP address, browser information, requested URL, date and time, and diagnostic or security logs. This technical traffic data is separate from the contents of files you process.</p>
    <h2>3. Advertising data and cookies</h2><p>When advertising is enabled, Google and other authorized advertising vendors may place or read cookies, use web beacons, IP addresses, or similar identifiers to serve, limit, personalize, secure, and measure advertisements. Google may use information from visits to this and other sites, subject to your choices and applicable law.</p>
    <h2>4. Consent and your choices</h2><p>Where required, a Google-certified consent management platform is used to request and record consent before eligible advertising storage or personalization. You can use the “Privacy and cookie settings” link supplied by Google to revisit your choices, change browser cookie settings, or manage personalized advertising in <a href="https://myadcenter.google.com/" target="_blank" rel="noreferrer">Google My Ad Center</a>.</p>
    <h2>5. Third-party services</h2><ul><li><a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noreferrer">GitHub Privacy Statement</a> — static site hosting.</li><li><a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a> and <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noreferrer">how Google uses data on partner sites</a> — advertising, measurement, fraud prevention, and rewarded ads.</li></ul>
    <h2>6. Children, changes, and contact</h2><p>This service is a general-purpose document utility and is not directed to children. This policy may be updated when the tools, advertising providers, or legal requirements change. Material changes will be reflected on this page. For privacy questions, contact the operator through <a href="https://github.com/JustinLin099" target="_blank" rel="noreferrer">JustinLin099 on GitHub</a>.</p>
  </>;
  return <>
    <p className="legal-lead">本政策說明使用 Just PDF 小工具時會處理哪些資料，包括啟用 Google 廣告與獎勵式廣告後的情況。</p>
    <h2>1. 你處理的檔案</h2><p>你在工具中選取的 PDF 與圖片，由瀏覽器內執行的程式在本機處理；本站不會將檔案內容上傳到應用程式伺服器。重新整理或關閉頁面後，頁面工作記憶體中的檔案會被清除；已下載的成品則依瀏覽器設定保留在你的裝置上。</p>
    <h2>2. 技術資料與網站代管</h2><p>本站透過 GitHub Pages 提供。與一般網站代管服務相同，GitHub 可能接收 IP 位址、瀏覽器資訊、請求網址、日期時間，以及診斷或安全紀錄等網路資料。這些技術流量資料不包含你在工具中處理的檔案內容。</p>
    <h2>3. 廣告資料與 Cookie</h2><p>啟用廣告後，Google 與其他經授權的廣告技術供應商可能放置或讀取 Cookie，並使用網路信標、IP 位址或類似識別資訊，以提供、限制重複顯示、個人化、保護及衡量廣告。Google 可能依你的選擇與適用法律，使用你造訪本站及其他網站的相關資訊。</p>
    <h2>4. 同意與你的選擇</h2><p>在法律要求的地區，本站會透過 Google 認證的同意管理平台，在進行符合條件的廣告儲存或個人化前取得並記錄同意。你可以使用 Google 提供的「隱私權與 Cookie 設定」連結重新調整選擇，也可修改瀏覽器 Cookie 設定，或前往 <a href="https://myadcenter.google.com/" target="_blank" rel="noreferrer">Google 我的廣告中心</a>管理個人化廣告。</p>
    <h2>5. 第三方服務</h2><ul><li><a href="https://docs.github.com/zh/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noreferrer">GitHub 隱私權聲明</a>：靜態網站代管。</li><li><a href="https://policies.google.com/privacy?hl=zh-TW" target="_blank" rel="noreferrer">Google 隱私權政策</a>及<a href="https://policies.google.com/technologies/partner-sites?hl=zh-TW" target="_blank" rel="noreferrer">合作夥伴網站資料使用說明</a>：廣告、成效衡量、防止詐欺與獎勵式廣告。</li></ul>
    <h2>6. 兒童、政策更新與聯絡方式</h2><p>本站是一般用途的 PDF 工具，並非以兒童為主要對象。工具、廣告供應商或法規要求變更時，本政策可能更新；重大調整會反映於本頁。如有隱私問題，請透過 GitHub 聯絡網站經營者 <a href="https://github.com/JustinLin099" target="_blank" rel="noreferrer">JustinLin099</a>。</p>
  </>;
}

function AdvertisingContent({ locale }: { locale: LegalLocale }) {
  if (locale === "en") return <>
    <p className="legal-lead">Advertising helps keep the PDF tools free. Standard placements use Google AdSense, while the optional High-resolution unlock uses Google Ad Manager rewarded ads.</p>
    <h2>How advertising works</h2><p>Google and participating advertising vendors may select and measure ads using contextual information, approximate location inferred from an IP address, browser or device information, and—where consent has been given—previous activity. The operator does not receive the contents of your PDF or image files for ad targeting.</p>
    <h2>High-resolution rewarded ads</h2><p>Choosing High opens a clear opt-in prompt. If you agree, Google Ad Manager may provide a rewarded ad. High resolution is unlocked for the current page session only after Google sends a reward-granted event. Declining, closing early, or unavailable inventory leaves Standard available. Ad availability is controlled by Google and is not guaranteed.</p>
    <h2>Independence and responsibility</h2><p>Advertisements are provided by third parties. Their appearance is not an endorsement by Just PDF Tools or JustinLin099. Review an advertiser&apos;s own terms and privacy policy before purchasing, registering, or providing information. Never click an ad solely to support this site.</p>
    <h2>Controls</h2><p>Manage ad personalization through <a href="https://myadcenter.google.com/" target="_blank" rel="noreferrer">Google My Ad Center</a>. Where a consent message applies, use Google&apos;s “Privacy and cookie settings” link to withdraw or update consent.</p>
  </>;
  return <>
    <p className="legal-lead">廣告收入用來維持 PDF 工具免費提供。一般版位使用 Google AdSense；高解析解鎖則使用 Google Ad Manager 獎勵式廣告，並會與本站內容清楚區分。</p>
    <h2>廣告如何運作</h2><p>Google 與參與的廣告技術供應商可能使用網頁內容、由 IP 位址推估的概略位置、瀏覽器或裝置資訊，以及在你同意後的過往活動，選擇及衡量廣告。網站經營者不會取得你的 PDF 或圖片內容作為廣告目標設定資料。</p>
    <h2>高解析獎勵式廣告</h2><p>點選高解析後，本站會先顯示清楚的自願參與說明。你同意後，Google Ad Manager 可能提供獎勵式廣告；只有在 Google 回傳獎勵完成事件後，才會於本頁開啟期間解鎖高解析。拒絕、提早關閉或沒有廣告庫存時，仍可使用標準品質。廣告是否供應由 Google 決定，並不保證每次都會顯示。</p>
    <h2>廣告獨立性與使用者責任</h2><p>廣告由第三方提供；廣告出現不代表 Just PDF 小工具或 JustinLin099 對廣告主及其商品服務背書。購買、註冊或提供資料前，請自行閱讀廣告主的條款與隱私權政策。請勿為了支持本站而刻意點選廣告。</p>
    <h2>廣告控制</h2><p>你可以前往 <a href="https://myadcenter.google.com/" target="_blank" rel="noreferrer">Google 我的廣告中心</a>管理廣告個人化；適用同意訊息時，可透過 Google 提供的「隱私權與 Cookie 設定」連結撤回或更新同意。</p>
  </>;
}

function TermsContent({ locale }: { locale: LegalLocale }) {
  if (locale === "en") return <>
    <p className="legal-lead">By using Just PDF Tools, you agree to these terms. If you do not agree, do not use the service.</p>
    <h2>Permitted use</h2><p>You may use the tools for lawful files that you own or are authorized to process. Do not use the service to infringe intellectual property, privacy, confidentiality, or other rights, or to process unlawful or harmful material.</p>
    <h2>Your files and backups</h2><p>You retain responsibility for your files and results. Keep an original backup and verify every output before relying on it. Browser-based conversion or compression may change resolution, metadata, selectable text, links, forms, signatures, color, or layout.</p>
    <h2>No warranty and limitation</h2><p>The service is provided “as is” and may change or become unavailable. To the extent permitted by applicable law, the operator disclaims warranties and is not liable for lost files, corrupted output, lost profits, or indirect or consequential loss arising from use of the tools.</p>
    <h2>Third-party services and changes</h2><p>Hosting and advertising services are governed by their providers&apos; terms. These terms may be updated when the service changes; continued use after an update means you accept the revised terms.</p>
  </>;
  return <>
    <p className="legal-lead">使用 Just PDF 小工具即表示你同意本條款；若不同意，請停止使用本站。</p>
    <h2>允許的使用方式</h2><p>你只能處理自己擁有或已獲授權，且用途合法的檔案。不得使用本站侵害智慧財產權、隱私、機密或其他權利，也不得處理違法或有害內容。</p>
    <h2>檔案、備份與結果確認</h2><p>你必須自行對檔案及處理結果負責。請保留原始檔案備份，並在實際使用前確認輸出結果。瀏覽器轉檔或壓縮可能改變解析度、中繼資料、可選取文字、連結、表單、數位簽章、色彩或版面。</p>
    <h2>不提供保證與責任限制</h2><p>本站依現況提供，功能可能調整或暫時無法使用。在適用法律允許的最大範圍內，網站經營者不提供任何保證，也不對檔案遺失、輸出檔損毀、利益損失或使用工具所產生的間接、附帶或衍生損害負責。</p>
    <h2>第三方服務與條款更新</h2><p>網站代管與廣告服務另受其供應商條款規範。本條款可能隨服務調整而更新；更新後繼續使用本站，視為接受新版條款。</p>
  </>;
}

export default function LegalPage({ locale, kind }: { locale: LegalLocale; kind: LegalKind }) {
  const names = locale === "zh" ? { privacy: "隱私權政策", advertising: "廣告與 Cookie 聲明", terms: "使用條款" } : { privacy: "Privacy Policy", advertising: "Advertising & Cookie Notice", terms: "Terms of Use" };
  return <main className="liquid-site legal-site" lang={localeMeta[locale].htmlLang}>
    <LocaleFont locale={locale}/><Header locale={locale} />
    <article className="legal-card">
      <Link className="breadcrumb" href={hrefFor(locale)}>← {locale === "zh" ? "回到首頁" : "Back to home"}</Link>
      <span className="kicker">{locale === "zh" ? "網站政策" : "Site policies"}</span><h1>{names[kind]}</h1><p className="legal-updated">{locale === "zh" ? "最後更新：" : "Last updated: "}{updated[locale]}</p>
      <div className="legal-content">{kind === "privacy" ? <PrivacyContent locale={locale} /> : kind === "advertising" ? <AdvertisingContent locale={locale} /> : <TermsContent locale={locale} />}</div>
    </article>
    <Footer locale={locale} />
  </main>;
}
