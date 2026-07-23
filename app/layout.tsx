import type { Metadata } from "next";
import "./globals.css";
import AdSenseBootstrap from "./adsense-bootstrap";
import RewardedAdsBootstrap from "./rewarded-ads-bootstrap";
import ServiceWorkerRegistration from "./service-worker-registration";
import LocaleDocumentAttributes from "./locale-document-attributes";
import { getSiteOrigin } from "./seo-config.mjs";
import { tools } from "./tools-data";

const publicBase = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  other: { "google-adsense-account": "ca-pub-8324276990886065" },
  title: { default: "Just PDF 小工具｜免費、安全、瀏覽器內完成", template: "%s｜Just PDF 小工具" },
  description: `${tools.length} 款免費瀏覽器 PDF 工具：圖片轉換、壓縮、合併、分割、整理、OCR、簽名、表單、密碼保護與更多功能。省去上傳等待，檔案不離開裝置。`,
  openGraph: { type: "website", locale: "zh_TW", siteName: "Just PDF 小工具", images: [{ url: `${publicBase}/og.png`, width: 1536, height: 1024, alt: "Just PDF 小工具" }] },
  twitter: { card: "summary_large_image", images: [`${publicBase}/og.png`] },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-Hant" dir="ltr" suppressHydrationWarning data-scroll-behavior="smooth"><head><LocaleDocumentAttributes/><link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/></head><body><AdSenseBootstrap /><RewardedAdsBootstrap />{children}<ServiceWorkerRegistration /></body></html>;
}
