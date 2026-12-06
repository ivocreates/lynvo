/**
 * Search metadata for LYNVO's public sites: per-service titles, descriptions
 * and keywords written for what people actually type ("web development
 * company", "custom software development", "VAPT services"…), plus the
 * structured data (JSON-LD) Google uses for rich results.
 *
 * A service's own SEO title / description in the CMS still wins; these are
 * the defaults when those fields are empty.
 */

export const COMPANY = {
  legalName: "LYNVO Creative Solutions LLP",
  brand: "LYNVO",
  founder: "Ivo Pereira",
  partners: ["Ivo Pereira", "Pritesh Naik"],
  locality: "Sawantwadi",
  region: "Maharashtra",
  country: "IN",
  foundingYear: "2022",
};

type ServiceSeo = { title: string; description: string; keywords: string[]; faqs?: { question: string; answer: string }[] };

export const SERVICE_SEO: Record<string, ServiceSeo> = {
  "web-development": {
    title: "Web Development Company in India | Custom Websites",
    description:
      "LYNVO builds fast, mobile-first business websites, e-commerce stores and web apps with Next.js, React, WordPress and Shopify, for clients in India and worldwide.",
    keywords: ["web development", "web development company", "website development company in India", "custom website design", "Next.js developers", "React development", "WordPress development", "Shopify development", "e-commerce website", "website for small business", "web design agency"],
    faqs: [
      { question: "How long does a business website take?", answer: "A typical business website takes two to four weeks from the approved brief. Larger sites, stores and web apps are planned in milestones with dates agreed up front." },
      { question: "Do you build websites for clients outside India?", answer: "Yes. We work remotely with clients in other countries, quote in your currency and schedule calls in your business hours." },
      { question: "Will my website show up on Google?", answer: "Every site ships with technical SEO basics: fast loading, clean structure, metadata, a sitemap and Search Console setup. Ongoing SEO is available as a separate service." },
    ],
  },
  "ui-ux-brand-design": {
    title: "UI/UX Design Agency | Website & App Design",
    description: "User research, wireframes and polished UI design for websites, SaaS products and mobile apps, designed in Figma and handed over ready to build.",
    keywords: ["UI UX design", "UI/UX design agency", "website design", "app design", "Figma design", "product design", "user experience design", "SaaS design"],
  },
  "brand-identity-graphics": {
    title: "Brand Identity & Logo Design Agency",
    description: "Logo design, brand guidelines, business cards, letterheads, social media kits and print design that make a new business look established from day one.",
    keywords: ["logo design", "brand identity design", "branding agency", "graphic design company", "business card design", "brand guidelines", "letterhead design", "packaging design", "graphic designer India"],
  },
  "social-media-management": {
    title: "Social Media Management & Design Services",
    description: "Content calendars, post and reel design, and account management for Instagram, Facebook and LinkedIn, so your business shows up consistently.",
    keywords: ["social media management", "social media marketing agency", "Instagram management", "social media design", "content creation", "LinkedIn marketing"],
  },
  "seo-geo-optimization": {
    title: "SEO Services & Local SEO | Google Ranking",
    description: "Technical SEO, on-page optimisation, Google Business Profile and local SEO, plus GEO (optimising for AI search) to help customers find your business.",
    keywords: ["SEO services", "SEO company", "local SEO", "Google Business Profile optimisation", "search engine optimisation", "technical SEO", "GEO optimisation", "AI search optimisation", "rank on Google"],
  },
  "digital-strategy": {
    title: "Digital Strategy Consulting for Small Businesses",
    description: "A practical plan for getting your business online and growing: website, brand, search, social and automation, prioritised for your budget.",
    keywords: ["digital strategy", "digital transformation consulting", "online presence", "small business digital marketing", "go online"],
  },
  "vapt-security-audits": {
    title: "VAPT Services | Penetration Testing & Security Audits",
    description: "Vulnerability assessment and penetration testing (VAPT) for websites, web apps and APIs against the OWASP Top 10, with a clear report and fix guidance.",
    keywords: ["VAPT services", "penetration testing", "pentest company", "web application security testing", "security audit", "OWASP Top 10", "vulnerability assessment", "cybersecurity company India", "API security testing"],
    faqs: [
      { question: "What is VAPT?", answer: "Vulnerability Assessment and Penetration Testing: we scan for weaknesses, then safely try to exploit them, so you see real risk, not just a list of warnings." },
      { question: "What do I get at the end?", answer: "A report ranking each finding by severity, with evidence and step-by-step fixes, and a re-test once the fixes are in." },
    ],
  },
  "custom-software": {
    title: "Custom Software Development Company",
    description: "Custom business software built around how you work: billing, inventory, CRM, booking and staff tools, dashboards and automation. You own the code.",
    keywords: ["custom software development", "custom software company", "bespoke software", "business software development", "software development company in India", "CRM development", "ERP development", "inventory software"],
    faqs: [
      { question: "Why custom software instead of an off-the-shelf tool?", answer: "When ready-made tools force you into workarounds, spreadsheets and WhatsApp, custom software fits your process instead, and you stop paying per seat for features you don't use." },
      { question: "Who owns the software?", answer: "You do: the code, the data and the accounts we set up are yours." },
    ],
  },
  "app-development": {
    title: "Mobile App Development Company | Android & iOS",
    description: "Android, iOS and cross-platform apps built with Flutter and React Native, from MVP to launch on the Play Store and App Store.",
    keywords: ["app development company", "mobile app development", "Android app development", "iOS app development", "Flutter app development", "React Native development", "MVP development"],
  },
  "web3-blockchain": {
    title: "Web3 & Blockchain Development | Smart Contracts",
    description: "Smart contracts in Solidity, dApp front-ends and wallet integrations, built with security reviews from the start.",
    keywords: ["web3 development", "blockchain development company", "smart contract development", "Solidity developer", "dApp development"],
  },
  "business-software": {
    title: "Custom Business Software for Small Businesses",
    description: "Billing, inventory, booking and staff software designed around your workflow, replacing spreadsheets and WhatsApp with one simple system.",
    keywords: ["custom business software", "small business software", "billing software", "inventory management software", "booking system development", "custom software development"],
  },
  "web-applications": {
    title: "Web Application Development | Portals & Dashboards",
    description: "Secure web applications, client portals and admin dashboards built with modern frameworks and tested for security before launch.",
    keywords: ["web application development", "web app development company", "client portal development", "dashboard development", "SaaS development"],
  },
  "ai-automation": {
    title: "AI Automation & Chatbot Development Services",
    description: "AI assistants, chatbots and workflow automation that answer enquiries, process documents and connect your tools, so your team saves hours every week.",
    keywords: ["AI automation", "AI chatbot development", "workflow automation", "business process automation", "AI integration services", "WhatsApp chatbot"],
  },
  "integrations-apis": {
    title: "API Integration Services | Connect Your Business Tools",
    description: "Payment gateways, CRMs, accounting, WhatsApp and custom APIs connected so data flows between your systems without copy-paste.",
    keywords: ["API integration services", "API development", "payment gateway integration", "Razorpay integration", "CRM integration", "system integration"],
  },
  "managed-security": {
    title: "Website Security Hardening & Monitoring",
    description: "Ongoing security for websites and apps: hardening, updates, backups, uptime and threat monitoring, with fixes handled for you.",
    keywords: ["website security", "security monitoring", "website hardening", "managed security services", "malware removal", "website maintenance"],
  },
};

/** Studio-wide keywords for the home page and defaults. */
export const STUDIO_KEYWORDS = [
  "web development company",
  "website development",
  "custom software development",
  "graphic design",
  "brand identity design",
  "logo design",
  "SEO services",
  "VAPT",
  "cybersecurity",
  "app development",
  "digital agency India",
  "web design agency",
  "Sawantwadi",
  "Goa",
  "Maharashtra",
];

export function serviceSeo(slug: string) {
  return SERVICE_SEO[slug] ?? null;
}

type Social = { url: string }[];

/** Organization + local business data for every public page. */
export function organizationJsonLd(input: { url: string; name?: string; description: string; email?: string; phone?: string; logo: string; social: Social; address?: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${input.url}#organization`,
    name: input.name ?? COMPANY.brand,
    legalName: COMPANY.legalName,
    url: input.url,
    logo: input.logo,
    image: input.logo,
    description: input.description,
    foundingDate: COMPANY.foundingYear,
    founder: { "@type": "Person", name: COMPANY.founder },
    employee: COMPANY.partners.map((name) => ({ "@type": "Person", name, jobTitle: "Designated Partner" })),
    ...(input.email ? { email: input.email } : {}),
    ...(input.phone ? { telephone: input.phone } : {}),
    address: {
      "@type": "PostalAddress",
      ...(input.address ? { streetAddress: input.address } : {}),
      addressLocality: COMPANY.locality,
      addressRegion: COMPANY.region,
      addressCountry: COMPANY.country,
    },
    areaServed: [{ "@type": "Country", name: "India" }, { "@type": "Place", name: "Worldwide" }],
    knowsAbout: ["Web development", "Custom software development", "Graphic design", "Brand identity", "SEO", "Cybersecurity", "VAPT", "Mobile app development"],
    sameAs: input.social.map((link) => link.url).filter((url) => /^https:\/\//.test(url)),
  };
}

export function serviceJsonLd(input: { url: string; siteUrl: string; name: string; description: string; serviceType: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: input.name,
    serviceType: input.serviceType,
    description: input.description,
    url: input.url,
    provider: { "@id": `${input.siteUrl}#organization` },
    areaServed: [{ "@type": "Country", name: "India" }, { "@type": "Place", name: "Worldwide" }],
  };
}

export function faqJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: item.url })),
  };
}
