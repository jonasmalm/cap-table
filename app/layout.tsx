import type { Metadata, Viewport } from "next";
import { Archivo, Azeret_Mono } from "next/font/google";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "@/components/ThemeToggle";
import { APP_BG } from "@/lib/appIcon";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});

const azeretMono = Azeret_Mono({
  subsets: ["latin"],
  variable: "--font-azeret",
});

export const metadata: Metadata = {
  title: "Cap Table Simulator",
  description: "Simulate cap tables for startups with drag-and-drop modules",
  applicationName: "Cap Table",
  appleWebApp: { capable: true, title: "Cap Table" },
};

export const viewport: Viewport = {
  themeColor: APP_BG,
  width: "device-width",
  initialScale: 1,
  // Only the canvas zooms. This also stops iOS from zooming the page in when a small field gets focus.
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme may be changed by the init script before hydration, hence suppressHydrationWarning.
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* The app itself has little to read, so this points agents to what they can do with it */}
        <link rel="describedby" type="text/markdown" href="/llms.txt" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${archivo.variable} ${azeretMono.variable} font-mono antialiased min-h-screen overflow-hidden`}>
        {children}
      </body>
    </html>
  );
}
