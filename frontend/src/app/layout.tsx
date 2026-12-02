import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { APPEARANCE_SCRIPT } from "@/lib/appearance";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "RoadAlert", template: "%s · RoadAlert" },
  description: "Report a road accident in a minute; police, ambulance and rescue are alerted at once",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script below sets data-theme and data-accent before React hydrates
    <html lang="en" className={dmSans.variable} data-theme="dark" data-accent="orange" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
