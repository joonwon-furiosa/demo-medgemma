/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Images arrive as data URLs and are proxied server-side; nothing is written
  // to disk, so the default image optimiser is not involved.
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
};
export default nextConfig;
