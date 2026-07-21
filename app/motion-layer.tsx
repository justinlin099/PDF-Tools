"use client";

import { useEffect } from "react";

export default function MotionLayer(){
  useEffect(()=>{
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveal=Array.from(document.querySelectorAll<HTMLElement>(".section-heading,.tool-card,.trust-strip,.home-copy,.guide-grid,.faq,.related,.workbench,.ad-slot"));
    if(reduced){reveal.forEach(el=>el.classList.add("is-visible"));return;}
    document.documentElement.classList.add("motion-ready");
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("is-visible");observer.unobserve(entry.target)}}),{threshold:.12,rootMargin:"0px 0px -8%"});
    reveal.forEach(el=>observer.observe(el));
    const liquids=Array.from(document.querySelectorAll<HTMLElement>(".tool-card,.workbench,.related a"));
    const cleanups=liquids.map(el=>{const move=(event:PointerEvent)=>{const r=el.getBoundingClientRect();el.style.setProperty("--mx",`${((event.clientX-r.left)/r.width)*100}%`);el.style.setProperty("--my",`${((event.clientY-r.top)/r.height)*100}%`)};const leave=()=>{el.style.removeProperty("--mx");el.style.removeProperty("--my")};el.addEventListener("pointermove",move);el.addEventListener("pointerleave",leave);return()=>{el.removeEventListener("pointermove",move);el.removeEventListener("pointerleave",leave)}});
    const header=document.querySelector(".site-header");const scroll=()=>header?.classList.toggle("is-scrolled",window.scrollY>20);scroll();window.addEventListener("scroll",scroll,{passive:true});
    return()=>{observer.disconnect();cleanups.forEach(fn=>fn());window.removeEventListener("scroll",scroll)};
  },[]);
  return null;
}
