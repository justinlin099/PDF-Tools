export function buildToolStructuredData({ url, siteName, language, copy }) {
  return [
    {
      "@type": "SoftwareApplication",
      "@id": `${url}#software-application`,
      name: copy.name,
      url,
      description: copy.description,
      inLanguage: language,
      applicationCategory: "UtilitiesApplication",
      applicationSubCategory: "PDF utility",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript and a modern web browser",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      isAccessibleForFree: true,
      provider: { "@type": "Organization", name: siteName },
      creator: { "@type": "Person", name: "JustinLin099", url: "https://github.com/JustinLin099" },
    },
    {
      "@type": "HowTo",
      "@id": `${url}#how-to`,
      name: copy.title,
      description: copy.description,
      inLanguage: language,
      totalTime: "PT2M",
      mainEntityOfPage: url,
      step: copy.steps.map((text, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: `${index + 1}. ${text}`,
        text,
        url: `${url}#step-${index + 1}`,
      })),
    },
    {
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      inLanguage: language,
      mainEntityOfPage: url,
      mainEntity: copy.faq.map(item => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ];
}

export function buildHomeStructuredData({ url, siteName, language, description }) {
  return [{
    "@type": "WebSite",
    "@id": `${url}#website`,
    name: siteName,
    url,
    description,
    inLanguage: language,
    publisher: { "@type": "Person", name: "JustinLin099", url: "https://github.com/JustinLin099" },
  }];
}

export function serializeStructuredData(graph) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
