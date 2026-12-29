import type { Metadata } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import { ThemeScript } from "@/components/theme";
import "./globals.css";

const latin = Anek_Latin({ variable: "--font-latin", subsets: ["latin"] });
const devanagari = Anek_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], preload: false });

export const metadata: Metadata = {
  title: "PingBack",
  description: "Instagram comment, chat, and publishing automation",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script adds the saved theme to this element before React starts.
    <html lang="en" className={`${latin.variable} ${devanagari.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
