import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Archivo, Inter } from "next/font/google";
import "./globals.css";

// Apple devices use San Francisco; everyone else gets Inter, its closest relative.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--inter" });

// Headlines. It can be any width, which is what lets the letters stretch.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--archivo" });

export const metadata: Metadata = {
  title: "Sundial | LinkedIn autopilot",
  description: "Plan, publish and track your LinkedIn posts.",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
