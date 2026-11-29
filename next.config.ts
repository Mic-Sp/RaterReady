import type { NextConfig } from "next";

// Keep the synthetic stakeholder preview free of framework branding and developer controls.
const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ] }];
  },
  devIndicators: false,
  // Browser QA must not take over a learner's running dev server or its build lock.
  distDir: process.env.RATERREADY_BROWSER_TEST === "true" ? ".next-browser-tests" : ".next",
};

export default nextConfig;
