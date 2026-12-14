import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "@electric-sql/pglite", "nodemailer"],
  poweredByHeader: false,
  // as migrações são lidas do disco em tempo de execução: garante que entrem no bundle serverless
  outputFileTracingIncludes: { "/**": ["./db/migrations/*.sql"] },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
