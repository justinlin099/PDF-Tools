"use client";

import { useEffect, useState } from "react";
import type { Locale } from "./i18n";

export default function AdBlockNotice({locale}:{locale:Locale}){
  const [blocked,setBlocked]=useState(false);

  useEffect(()=>{
    const bait=document.createElement("div");
    bait.className="adsbox ad-banner ad-placement ad-unit";
    bait.setAttribute("aria-hidden","true");
    bait.style.cssText="position:absolute;left:-10000px;top:-10000px;width:1px;height:1px;pointer-events:none";
    document.body.appendChild(bait);
    const timer=window.setTimeout(()=>{
      const style=window.getComputedStyle(bait);
      setBlocked(bait.offsetHeight===0||bait.offsetWidth===0||style.display==="none"||style.visibility==="hidden");
      bait.remove();
    },700);
    return()=>{window.clearTimeout(timer);bait.remove()};
  },[]);

  if(!blocked)return null;
  return <div className="adblock-note" role="status"><b>{locale==="zh"?"看起來你正在使用廣告封鎖工具":"It looks like an ad blocker is active"}</b><p>{locale==="zh"?"所有 PDF 工具仍可正常使用。如果本站對你有幫助，可以考慮將本站加入允許名單。":"All PDF tools still work. If this site helps you, consider adding it to your allowlist."}</p></div>;
}
