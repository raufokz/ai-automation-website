/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Only the Hostinger build needs the self-contained server (see DEPLOY-HOSTINGER.md).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  experimental: {
    // pdf-parse is a CommonJS package that should not be bundled by webpack.
    // mysql2 stays in node_modules so the deploy's database step can load it.
    serverComponentsExternalPackages: ["pdf-parse", "mysql2"],
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
