import type { NextConfig } from "next";

// What every response tells the browser. `frame-ancestors` and X-Frame-Options stop another site framing a screen so that a
// click lands on something like "Reset two-step" or "Unlock" in Settings; the rest are the usual inexpensive hardening. There is
// no script-source policy yet (it needs nonces for Next's inline scripts), so this one only names the directives that are safe
// without it. HSTS is sent in production only: it is for https, and would stick to localhost in development.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  // The "X-Powered-By: Next.js" header tells a visitor what to look up exploits for.
  poweredByHeader: false,
  // A build starts one worker per CPU core, and each needs memory it has to be able to commit. On a computer with many cores and little free
  // memory that made `next build` die with "JavaScript heap out of memory" after compiling fine; two workers need far less and cost little time.
  experimental: { cpus: 2 },
  // In development Next prints every Server Action's arguments to the terminal. Some of ours carry a password or a platform's key
  // (Connections), and a terminal is copied, pasted and screenshotted, so nothing is printed.
  logging: { serverFunctions: false },
  async headers() {
    return [
      // Every screen refuses to be framed, except the public card Shopify shows inside its admin, which only Shopify's own addresses may frame.
      { source: "/((?!embed).*)", headers: securityHeaders },
      {
        source: "/embed",
        headers: [
          ...securityHeaders.filter((h) => h.key !== "X-Frame-Options" && h.key !== "Content-Security-Policy"),
          { key: "Content-Security-Policy", value: "frame-ancestors https://admin.shopify.com https://*.myshopify.com; base-uri 'self'; form-action 'self'; object-src 'none'" },
        ],
      },
      // The service worker is checked against the server on every visit, so a new version reaches the installed app at once.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
};

export default nextConfig;
