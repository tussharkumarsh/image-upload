import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/**
 * Thumbnails are resized by Vercel Image Optimization. Only this project's Blob
 * store may be used as a source: its host comes from the store id inside
 * BLOB_READ_WRITE_TOKEN ("vercel_blob_rw_<storeId>_<secret>"); only the id is read.
 */
const storeId = process.env.BLOB_READ_WRITE_TOKEN?.split("_")[3]?.toLowerCase();
const blobHost = storeId ? `${storeId}.public.blob.vercel-storage.com` : "*.public.blob.vercel-storage.com";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: blobHost, pathname: "/**" }],
    formats: ["image/webp"],
    qualities: [70],
    imageSizes: [160, 256, 384],
    deviceSizes: [640, 828, 1080],
    // Files never change under the same name, so resized copies can be kept for 30 days.
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  // The dashboard is per-user and fully dynamic, so Cache Components is off.
  cacheComponents: false,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
