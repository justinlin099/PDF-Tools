"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

export default function AdSenseBootstrap() {
  const pathname = usePathname();
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  const isPrivacyPolicy = /(^|\/)privacy\/?$/.test(pathname);

  if (isPrivacyPolicy || !consentReady || !client || !/^ca-pub-\d+$/.test(client)) return null;

  return (
    <Script
      id="adsense-bootstrap"
      async
      strategy="afterInteractive"
      crossOrigin="anonymous"
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
    />
  );
}
