"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

export default function RewardedAdsBootstrap() {
  const pathname = usePathname();
  const adUnit = process.env.NEXT_PUBLIC_GAM_REWARDED_AD_UNIT?.trim();
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";
  const isPrivacyPolicy = /(^|\/)privacy\/?$/.test(pathname);

  if (isPrivacyPolicy || !consentReady || !adUnit || !/^\/\d+\/.+/.test(adUnit)) return null;

  return <Script id="google-publisher-tag" async strategy="afterInteractive" crossOrigin="anonymous" src="https://securepubads.g.doubleclick.net/tag/js/gpt.js" />;
}
