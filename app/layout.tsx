import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Morrow | A quieter kind of AI chat",
  description: "A thoughtful space to ask, explore, and make progress.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
