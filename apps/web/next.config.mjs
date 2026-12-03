/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // Legacy proxy rewrites for the local dev / free-tier deployments.
  // Resolved at request time from process.env so container/deploy env wins
  // over the inlined NEXT_PUBLIC_* fallbacks baked into the browser bundle.
  async rewrites() {
    const relayBase = (
      process.env.NEXT_PUBLIC_RELAY_URL || "http://localhost:8080"
    ).replace(/\/+$/, "");
    const voiceBase = (
      process.env.NEXT_PUBLIC_VOICE_URL || "http://localhost:8000"
    ).replace(/\/+$/, "");
    return [
      {
        source: "/api/relay/:path*",
        destination: `${relayBase}/:path*`,
      },
      {
        source: "/api/voice/:path*",
        destination: `${voiceBase}/:path*`,
      },
    ];
  },
};

export default nextConfig;