"use client";

import { useEffect, useRef } from "react";
import { ADSENSE_CLIENT } from "./adsense-config";

declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
  }
}

export default function AdSenseUnit({slot,format}:{slot:string;format:"horizontal"|"rectangle"}) {
  const elementRef = useRef<HTMLModElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element || element.dataset.adRequested === "true") return;

    element.dataset.adRequested = "true";
    window.adsbygoogle = window.adsbygoogle || [];
    window.adsbygoogle.push({});
  }, []);

  return (
    <ins
      ref={elementRef}
      className="adsbygoogle"
      style={{display:"block"}}
      data-ad-client={ADSENSE_CLIENT}
      data-ad-slot={slot}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}
