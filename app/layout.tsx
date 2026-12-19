import type { Metadata } from "next";
import { Archivo, Azeret_Mono } from "next/font/google";
import "./globals.css";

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
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${archivo.variable} ${azeretMono.variable} font-mono antialiased min-h-screen overflow-hidden`}>
        {children}
      </body>
    </html>
  );
}
