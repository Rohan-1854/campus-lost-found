import { AppShell } from "@/components/AppShell";

/** Every page of the site, inside the header and footer. (The /embed widget sits outside this group.) */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
