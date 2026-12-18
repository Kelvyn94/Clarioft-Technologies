import "./studio.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Marketing Studio | Clarioft Technologies",
  description: "Private marketing workspace for Clarioft Technologies.",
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
