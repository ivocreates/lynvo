import type { Metadata } from "next";
import { Space_Grotesk, Manrope, JetBrains_Mono } from "next/font/google";
import { getSiteUrl } from "@/lib/env";
import "./globals.css";

// All three are variable fonts. Leaving `weight` out loads the full weight axis
// (Space Grotesk 300–700, Manrope 200–800, JetBrains Mono 100–800), so <strong>,
// font-semibold and font-bold use the real bold glyphs instead of faux bold.
// Manrope used to load only 400/500, which made bold text in letters and
// documents render as synthesised or medium weight, especially in print/PDF.
const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
});

const body = Manrope({
  subsets: ["latin"],
  variable: "--font-body",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "LYNVO - Linking Ideas to Innovation",
    template: "%s · LYNVO",
  },
  description:
    "LYNVO is a digital studio that builds, redesigns, troubleshoots, and ships websites, brands, software, and growth systems.",
  keywords: ["digital studio", "web development", "brand design", "SEO", "cybersecurity", "Web3", "Sawantwadi"],
  // No site-wide canonical: each page declares its own (a canonical of "/" here
  // was inherited by every page and told Google they were all the home page).
  icons: { icon: "/favicon.png" },
  manifest: "/site.webmanifest",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {


  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        {children}
      </body>
    </html>
  );
}
