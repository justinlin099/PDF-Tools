import type { Metadata } from "next";
import "./globals.css";
import AdSenseBootstrap from "./adsense-bootstrap";
import RewardedAdsBootstrap from "./rewarded-ads-bootstrap";

const publicBase = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://example.github.io/pdf-tools"),
  other: { "google-adsense-account": "ca-pub-8324276990886065" },
  title: { default: "Just PDF 小工具｜免費、安全、瀏覽器內完成", template: "%s｜Just PDF 小工具" },
  description: "12 款免費瀏覽器 PDF 工具：圖片與 WebP 雙向轉換、壓縮、合併、分割、密碼保護、解鎖與加浮水印。省去上傳等待，檔案不離開裝置。",
  openGraph: { type: "website", locale: "zh_TW", siteName: "Just PDF 小工具", images: [{ url: `${publicBase}/og.png`, width: 1536, height: 1024, alt: "Just PDF 小工具" }] },
  twitter: { card: "summary_large_image", images: [`${publicBase}/og.png`] },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-Hant" data-scroll-behavior="smooth"><head><link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/></head><body><AdSenseBootstrap /><RewardedAdsBootstrap />{children}</body></html>;
}
