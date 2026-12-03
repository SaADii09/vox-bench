import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}