import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (docker/Dockerfile).
  output: "standalone",
  // Dev Server Function traces print raw arguments, including passwords.
  logging: { serverFunctions: false },
  experimental: {
    // KYC documents (up to 10 MB) are uploaded through a Server Action; leave room for the
    // multipart overhead (contract → Onboarding).
    serverActions: { bodySizeLimit: "11mb" },
  },
};

export default nextConfig;
