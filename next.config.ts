import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (docker/Dockerfile).
  output: "standalone",
  // Dev Server Function traces print raw arguments, including passwords.
  logging: { serverFunctions: false },
  // "Paybill messages" became "Provider callbacks"; keep old links and bookmarks working.
  async redirects() {
    return [
      { source: "/collections/messages", destination: "/collections/callbacks", permanent: true },
      {
        source: "/collections/messages/:id",
        destination: "/collections/callbacks/:id",
        permanent: true,
      },
    ];
  },
  experimental: {
    // KYC documents (up to 10 MB) are uploaded through a Server Action; leave room for the
    // multipart overhead (contract → Onboarding).
    serverActions: { bodySizeLimit: "11mb" },
    agentUpgrade: "security",
  },
};

export default nextConfig;
