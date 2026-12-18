import "./studio.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Marketing Studio Preview",
  description: "Private development preview for the Clarioft Marketing Studio.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function MarketingStudioLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
