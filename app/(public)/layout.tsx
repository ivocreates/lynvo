import type { Metadata } from "next";
import Navbar from "@/components/layout/navbar";
import Footer from "@/components/layout/footer";
import JsonLd from "@/components/seo/json-ld";
import { getStudioUrl } from "@/lib/env";
import { getSiteSettings, getSocialLinks, settingsMap } from "@/lib/queries";
import { STUDIO_KEYWORDS, organizationJsonLd } from "@/lib/seo";

// Content comes from D1 on every request (CMS edits show immediately).
export const dynamic = "force-dynamic";

const DESCRIPTION =
  "LYNVO is a web development, custom software, graphic design and cybersecurity studio. Websites, apps, brand identities, SEO and VAPT for businesses in India and worldwide.";

export const metadata: Metadata = {
  metadataBase: new URL(getStudioUrl()),
  title: {
    default: "LYNVO — Web Development, Custom Software, Design & Cybersecurity",
    template: "%s · LYNVO",
  },
  description: DESCRIPTION,
  keywords: STUDIO_KEYWORDS,
  authors: [{ name: "Ivo Pereira" }],
  creator: "LYNVO Creative Solutions LLP",
  openGraph: { siteName: "LYNVO", type: "website", locale: "en_IN", images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: "LYNVO" }] },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [settingsRows, social] = await Promise.all([getSiteSettings(), getSocialLinks()]);
  const settings = settingsMap(settingsRows);
  const url = getStudioUrl().replace(/\/$/, "");

  return (
    <div className="flex min-h-screen flex-col">
      <JsonLd
        data={organizationJsonLd({
          url: `${url}/`,
          description: DESCRIPTION,
          email: settings.contact_email || undefined,
          phone: settings.contact_phone ? `+91${settings.contact_phone.replace(/\D/g, "").slice(-10)}` : undefined,
          logo: `${url}/icons/icon-512.png`,
          social,
          address: settings.address || undefined,
        })}
      />
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
