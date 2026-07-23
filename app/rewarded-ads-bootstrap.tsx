"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isAdFreePolicyPath } from "./ad-policy.mjs";

export default function RewardedAdsBootstrap() {
  const pathname = usePathname();
  const adUnit = process.env.NEXT_PUBLIC_GAM_REWARDED_AD_UNIT?.trim();
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  const enabled = Boolean(consentReady && adUnit && /^\/\d+\/.+/.test(adUnit) && !isAdFreePolicyPath(pathname));

  useEffect(() => {
    const id = "google-publisher-tag";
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
    script.src = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";
    document.head.appendChild(script);
  }, [enabled]);

  return null;
}
