import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sales Overview | Aurum Property Group",
  description: "Portfolio performance and inventory position for Aurum Residences.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
