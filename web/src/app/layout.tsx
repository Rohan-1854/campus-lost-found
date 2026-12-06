import type { Metadata, Viewport } from "next";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/public-sans";
import "./globals.css";
import { SessionProvider } from "@/lib/session";
import { LiveProvider } from "@/lib/live";
import { site } from "@/lib/site";
import { ServiceWorkerSetup } from "@/components/PhoneAlerts";
import { LangProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: { default: site.collegeName ? `Lost & Found, ${site.collegeName}` : "Campus Lost & Found", template: "%s | Lost & Found" },
  description: "Report found items, find what you lost, and get it back through a verified security handover.",
  applicationName: "Lost & Found",
  appleWebApp: { capable: true, title: "Lost & Found", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The college's own colour, when set (NEXT_PUBLIC_BRAND_COLOR)
    <html lang="en" style={site.brandColor ? ({ "--brand": site.brandColor } as React.CSSProperties) : undefined}>
      <body className="antialiased">
        <LangProvider>
          <SessionProvider>
            <LiveProvider>
              <ServiceWorkerSetup />
              {children}
            </LiveProvider>
          </SessionProvider>
        </LangProvider>
      </body>
    </html>
  );
}
