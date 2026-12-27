/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  eslint: {
    ignoreDuringBuilds: false,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/institution/slug/:slug/courses/:courseId/learn",
        destination: "/courses/:courseId/learn",
        permanent: false,
      },
      {
        source: "/institution/slug/:slug/courses/:courseId",
        destination: "/courses/:courseId",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: process.env.API_GATEWAY_INTERNAL_URL || "http://api-gateway:8080/api/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
