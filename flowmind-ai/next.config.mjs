/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Only the Hostinger build needs the self-contained server (see DEPLOY-HOSTINGER.md).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // pdf-parse is a CommonJS package that should not be bundled by webpack.
  // mysql2 stays in node_modules so the deploy's database step can load it.
  serverExternalPackages: ["pdf-parse", "mysql2"],
  // Nothing uses next/image. This switches off the /_next/image endpoint, which
  // had critical advisories and could be made to fetch any https address.
  images: { unoptimized: true },
};

export default nextConfig;
