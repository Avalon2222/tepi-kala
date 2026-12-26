import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { cafe } from "@/data/cafe";
import "./globals.css";

const sans = localFont({ src: "../fonts/plus-jakarta-sans.woff2", variable: "--font-sans", weight: "200 800", display: "swap" });
const serif = localFont({
  src: [
    { path: "../fonts/fraunces.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-serif",
  display: "swap",
});

const url = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const title = `${cafe.name} · Asisten chat AI untuk kafe`;
const description = "Demo asisten chat AI untuk kafe: menjawab soal menu dan jam buka, memberi rekomendasi, menerima reservasi meja dan pesanan pickup. Proyek konsep, kafenya fiktif.";

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title,
  description,
  applicationName: cafe.name,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: cafe.name, title, description, url: "/", locale: "id_ID", alternateLocale: ["en_US"], images: [{ url: "/og.png", width: 1200, height: 630, alt: title }] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  // Demo untuk bisnis fiktif, jadi tidak perlu muncul di mesin pencari.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#f4ede2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
