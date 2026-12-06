import localFont from "next/font/local";
import PortfolioHeader from "../components/PortfolioHeader";
import PortfolioFooter from "../components/PortfolioFooter";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const fontSans = localFont({
  src: "./fonts/Inter-Variable.ttf",
  variable: "--font-sans",
  weight: "100 900",
  display: "swap",
});

const fontMono = localFont({
  src: "./fonts/JetBrainsMono-Variable.ttf",
  variable: "--font-mono",
  weight: "100 800",
  display: "swap",
});

const fontMonoItalic = localFont({
  src: "./fonts/JetBrainsMono-Italic-Variable.ttf",
  variable: "--font-mono-italic",
  weight: "100 800",
  style: "italic",
  display: "swap",
});

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "VoxBench";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — TTFA Waterfall & Chaos Bench`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Real-time oscilloscope + per-hop TTFA waterfall, deterministic packet-loss/jitter/barge-in chaos controls, and a barge-in test trigger for the VoxBench voice pipeline.",
  applicationName: APP_NAME,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fontSans.variable} ${fontMono.variable} ${fontMonoItalic.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>

        <PortfolioHeader />

        <main id="main">{children}</main>

        <PortfolioFooter />
      </body>
    </html>
  );
}