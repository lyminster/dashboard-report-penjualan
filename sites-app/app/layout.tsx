import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SalesPilot Commerce",
  description: "Dashboard laporan penjualan Shopee dan TikTok Shop.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
