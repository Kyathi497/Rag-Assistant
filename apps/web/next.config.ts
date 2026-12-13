import type { NextConfig } from "next";

// The browser only talks to this app. /api/* is forwarded to the NestJS API,
// so the login cookie is same-origin and CORS never comes into play.
const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // Tailwind v4 runs as a Turbopack loader on every .css file.
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
