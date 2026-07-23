"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isAdFreePolicyPath } from "./ad-policy.mjs";
import { ADSENSE_CLIENT } from "./adsense-config";

export default function AdSenseBootstrap() {
  const pathname = usePathname();
  const configuredClient = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
  const client = configuredClient && /^ca-pub-\d+$/.test(configuredClient) ? configuredClient : ADSENSE_CLIENT;
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  const enabled = consentReady && !isAdFreePolicyPath(pathname);

  useEffect(() => {
    const id = "adsense-bootstrap";
    const existing = document.getElementById(id);
    if (!enabled) {
      existing?.remove();
      return;
    }
    if (existing) return;

    const script = document.createElement("script");
    script.id = id;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
    document.head.appendChild(script);
  }, [client, enabled]);

  return null;
}
