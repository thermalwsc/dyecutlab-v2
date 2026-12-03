import type { NextConfig } from "next";

/* Browser safety headers on every page. No Content-Security-Policy yet: it needs a careful pass over
   the Square checkout and the Google sign-in first. Vercel already adds Strict-Transport-Security. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      /* The old "Start your project" quote form is retired in favour of the AI
         chat. Temporary (not permanent) so it can be switched back; see
         START_PROJECT_HREF in lib/contact.ts. */
      { source: "/start", destination: "/app", permanent: false },
    ];
  },
};

export default nextConfig;
