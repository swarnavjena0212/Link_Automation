import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Host_Grotesk } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const font = Host_Grotesk({ subsets: ["latin"], variable: "--font" });

export const metadata: Metadata = {
  title: "Sundial | LinkedIn autopilot",
  description: "Plan, publish and track your LinkedIn posts.",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Runs before paint so a saved theme never flashes.
const theme = `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={font.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
