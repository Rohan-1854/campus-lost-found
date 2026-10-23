import type { NextConfig } from "next";

// 127.0.0.1 rather than localhost: on Windows "localhost" can resolve to IPv6 first.
const API_URL = process.env.API_URL || "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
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
