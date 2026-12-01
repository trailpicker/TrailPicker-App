import type { NextConfig } from "next";
import { imageHosts } from "./lib/image-hosts";

const nextConfig: NextConfig = {
    experimental: { serverActions: { bodySizeLimit: "4mb" } },
    images: {
        remotePatterns: imageHosts.map(hostname => ({ protocol: "https" as const, hostname, port: "", pathname: "/**" })),
        maximumRedirects: 0,
    },
};

export default nextConfig;
