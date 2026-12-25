import type { Metadata, Viewport } from "next";
import "../globals.css";

// Public menus are a separate root layout: no dashboard chrome, language set per restaurant.
export const metadata: Metadata = { title: "Menu" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function PublicLayout({ children }: LayoutProps<"/m">) {
  return (
    <html className="h-full antialiased">
      <body className="min-h-full bg-white text-zinc-900">{children}</body>
    </html>
  );
}
