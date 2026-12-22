import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16 writes an AGENTS.md into the project on every `next dev`; keep the
  // repo free of generated files.
  agentRules: false,
  experimental: { agentUpgrade: false, agentFeedback: false },
};

export default nextConfig;
