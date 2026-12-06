import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DEADFALL — Confidential Tactical Heist",
    short_name: "DEADFALL",
    description:
      "Asynchronous confidential 4×4 tactical heist game powered by Zama FHEVM on Ethereum Sepolia.",
    start_url: "/",
    display: "standalone",
    background_color: "#07090C",
    theme_color: "#07090C",
    orientation: "any",
    categories: ["games", "strategy"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
