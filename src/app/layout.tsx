import type { Metadata } from "next";
import { Barlow, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./workspace.css";
import "./companies.css";
import "./work-log.css";
import "./shift.css";
import "./clean.css";
import "./stage-6d.css";
import "./admin.css";
import "./dialer.css";
import "./cream.css";
import "./option-b.css";

// Fonts (decision 41): Barlow for text, headings and numbers; JetBrains Mono for codes and keys.
// next/font downloads them at build time and serves them from the app itself.
const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--barlow",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--jetbrains",
});
export const metadata: Metadata = {
  title: "Estipro CRM",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={[barlow.variable, jetbrains.variable, "optB"].join(" ")}>
      <body>{children}</body>
    </html>
  );
}
