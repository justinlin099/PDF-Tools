import Script from "next/script";

export default function AdSenseBootstrap() {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
  const consentReady = process.env.NEXT_PUBLIC_ADSENSE_CONSENT_READY === "true";

  if (!consentReady || !client || !/^ca-pub-\d+$/.test(client)) return null;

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
