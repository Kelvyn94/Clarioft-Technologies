import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  async rewrites() {
    const productionApiBase = "https://clarioft-marketing-api.onrender.com";
    const developmentApiBase = "http://127.0.0.1:8000";
    const apiBase = process.env.MARKETING_API_PROXY_TARGET || process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === "production" ? productionApiBase : developmentApiBase);
    return [
      {
        source: "/api/marketing/:path*",
        destination: `${apiBase}/api/marketing/:path*`,
      },
    ];
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  async headers() {
    if (process.env.NODE_ENV !== "production") {
      return [];
    }

    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
