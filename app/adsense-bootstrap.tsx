"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { isAdFreePolicyPath } from "./ad-policy.mjs";
import { ADSENSE_CLIENT } from "./adsense-config";

export default function AdSenseBootstrap() {
  const pathname = usePathname();
  const configuredClient = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
  const client = configuredClient && /^ca-pub-\d+$/.test(configuredClient) ? configuredClient : ADSENSE_CLIENT;
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  if (isAdFreePolicyPath(pathname) || !consentReady) return null;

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
