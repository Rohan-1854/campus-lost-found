import type { NextConfig } from "next";

// 127.0.0.1 rather than localhost: on Windows "localhost" can resolve to IPv6 first.
const API_URL = process.env.API_URL || "http://127.0.0.1:4000";

const isDev = process.env.NODE_ENV !== "production";

// Content Security Policy: the pages may only load scripts, styles, images and connections from
// this same site, so injected markup can't pull in code from elsewhere or send data away.
// ('unsafe-inline' is needed for Next.js's own start-up scripts; 'unsafe-eval' only while developing.)
const csp = [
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
  "frame-ancestors 'none'",
].join("; ");

// HTTPS hosts (Render sets RENDER=true) also tell browsers to always use HTTPS.
const https = process.env.RENDER === "true" || process.env.FORCE_HSTS === "true";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The repository root has its own package.json (the launcher); this app lives in web/.
  outputFileTracingRoot: process.cwd(),
  cacheComponents: true,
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
    return [
      {
        source: "/:path*",
        headers: [
          // The app's own pages may use the camera (photos, handover); nothing else is allowed.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: csp },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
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
