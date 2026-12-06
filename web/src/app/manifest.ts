import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

/** Lets phones install the site as an app ("Add to Home screen" / "Install app"). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: site.collegeName ? `Lost & Found, ${site.collegeName}` : "Campus Lost & Found",
    short_name: "Lost & Found",
    description: "Report found items, find what you lost, and get it back through a verified security handover.",
    start_url: "/dashboard?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: site.brandColor || "#16213e",
    categories: ["education", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "I found something", short_name: "Found", url: "/report", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "I lost something", short_name: "Lost", url: "/lost/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Found items", short_name: "Board", url: "/board", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
