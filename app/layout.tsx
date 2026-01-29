import type { Metadata } from "next";
import "./globals.css";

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
      <body className="antialiased min-h-screen overflow-hidden">
        {children}
      </body>
    </html>
  );
}
