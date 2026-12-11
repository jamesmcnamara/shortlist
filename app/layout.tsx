import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { MotionProvider } from "./components/MotionProvider";
import { BottomNav } from "./components/BottomNav";
import "./globals.css";
import { DataProvider } from "./lib/data/DataProvider";

export const metadata: Metadata = {
  title: "Shortlist",
  description: "Keep track of what to watch next.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-512.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Shortlist",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#386d87",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <MotionProvider>
          <DataProvider>
            {children}
            <BottomNav />
          </DataProvider>
        </MotionProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
