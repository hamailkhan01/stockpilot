import type { Metadata } from "next";
import "./globals.css";

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: "StockPilot | AI inventory agent for restaurants, factories and hospitals",
  description: "Forecasts what you'll use, warns before anything runs out, and drafts purchase orders that respect case packs, minimum orders, shelf life, storage and budget. You approve every order.",
  openGraph: { title: "StockPilot: never run out, never over-order", description: "AI inventory agent for restaurants, factories and hospitals.", type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
