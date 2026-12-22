import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Page Inspector",
  description:
    "Paste a URL to see its title, meta description, H1 count and word count.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
