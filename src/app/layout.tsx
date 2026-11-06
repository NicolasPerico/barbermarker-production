import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Instrument_Sans } from "next/font/google";
import { GlobalLoader } from "@/components/ui/GlobalLoader";
import { CookieNotice } from "@/components/legal/CookieNotice";
import "./globals.css";

const display = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-display" });
const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "BarberMarker", template: "%s · BarberMarker" },
  description: "Gestão inteligente para barbearias.",
};

export const viewport: Viewport = { themeColor: "#09090B" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-screen antialiased">
        {children}
        <GlobalLoader />
        <CookieNotice />
      </body>
    </html>
  );
}
