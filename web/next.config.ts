import type { NextConfig } from "next";

// 127.0.0.1 rather than localhost: on Windows "localhost" can resolve to IPv6 first.
const API_URL = process.env.API_URL || "http://127.0.0.1:4000";

const isDev = process.env.NODE_ENV !== "production";

// Content Security Policy: the pages may only load scripts, styles, images and connections from
// this same site, so injected markup can't pull in code from elsewhere or send data away.
// ('unsafe-inline' is needed for Next.js's own start-up scripts; 'unsafe-eval' only while developing.)
const cspFor = (frameAncestors: string) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors ${frameAncestors}`,
].join("; ");
const csp = cspFor("'none'");

// Sites allowed to show the /embed widget in a frame, e.g. "https://www.yourcollege.edu https://*.yourcollege.edu".
// Only the widget can be framed; every other page refuses to be shown inside another site.
const EMBED_ORIGINS = (process.env.EMBED_ORIGINS || "").trim();

// HTTPS hosts (Render sets RENDER=true) also tell browsers to always use HTTPS.
const https = process.env.RENDER === "true" || process.env.FORCE_HSTS === "true";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The repository root has its own package.json (the launcher); this app lives in web/.
  outputFileTracingRoot: process.cwd(),
  cacheComponents: true,
  experimental: { agentUpgrade: false },
  partialPrefetching: true,
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const common = [
      // The app's own pages may use the camera (photos, handover); nothing else is allowed.
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
    ];
    return [
      {
        // Every page except the embeddable widget
        source: "/:path((?!embed).*)",
        headers: [
          ...common,
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: csp },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        // The widget the college website can show (see docs/INTEGRATION.md)
        source: "/embed/:path*",
        headers: [...common, { key: "Content-Security-Policy", value: cspFor(`'self' ${EMBED_ORIGINS}`.trim()) }],
      },
    ];
  },
  // The browser talks to /api on the same origin, so the session cookie just works.
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/api/:path*` },
      { source: "/media/:path*", destination: `${API_URL}/media/:path*` },
    ];
  },
};

export default nextConfig;
