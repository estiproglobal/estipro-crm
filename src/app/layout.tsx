import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./workspace.css";
import "./companies.css";
import "./work-log.css";
import "./shift.css";

const archivo = localFont({
  src: "./fonts/archivo-latin-standard-normal.woff2",
  variable: "--archivo",
  weight: "100 900",
  adjustFontFallback: false,
});
const sans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600" },
  ],
  variable: "--plex",
  adjustFontFallback: false,
});
const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500" },
  ],
  variable: "--mono",
  adjustFontFallback: false,
});
export const metadata: Metadata = {
  title: "Estipro CRM",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={[archivo.variable, sans.variable, mono.variable].join(" ")}
    >
      <body>{children}</body>
    </html>
  );
}
