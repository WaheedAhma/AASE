import path from "path";
import type { NextConfig } from "next";

const isStandaloneBuild = process.argv.some((arg) => arg === "build");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(__dirname),
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 50,
  },
  ...(isStandaloneBuild ? { output: "standalone" as const } : {}),
};

export default nextConfig;
