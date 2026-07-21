import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Just PDF Tools | Fast, private browser PDF tools",
    template: "%s | Just PDF Tools",
  },
  openGraph: {
    locale: "en_US",
    siteName: "Just PDF Tools",
  },
};

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
