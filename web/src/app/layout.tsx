import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/public-sans";
import "./globals.css";
import { SessionProvider } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { LiveProvider } from "@/lib/live";

export const metadata: Metadata = {
  title: "Campus Lost & Found",
  description: "Report found items, find what you lost, and get it back through a verified security handover.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <SessionProvider>
          <LiveProvider>
            <AppShell>{children}</AppShell>
          </LiveProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
