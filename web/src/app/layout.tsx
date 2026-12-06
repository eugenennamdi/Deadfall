import type { Metadata, Viewport } from "next";
import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Providers } from "./providers";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://playdeadfall.vercel.app";

const TITLE = "DEADFALL — Confidential 4×4 Tactical Heist on Zama FHEVM";
const DESCRIPTION =
  "Asynchronous confidential 4×4 heist protocol on Ethereum Sepolia. Blind encrypted vaults, hidden 4-step raid paths, silently mutating traps, ERC-7984 confidential stakes, and KMS-verified fairness.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: "%s · DEADFALL",
  },
  description: DESCRIPTION,
  applicationName: "DEADFALL",
  category: "game",
  keywords: [
    "DEADFALL",
    "Zama",
    "FHEVM",
    "Fully Homomorphic Encryption",
    "Confidential Gaming",
    "ERC-7984",
    "Ethereum Sepolia",
    "Onchain Strategy Game",
    "TFHE",
    "Cryptographic Fairness",
  ],
  authors: [{ name: "DEADFALL Protocol" }],
  creator: "DEADFALL Protocol",
  publisher: "DEADFALL Protocol",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "DEADFALL",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "DEADFALL — Confidential 4×4 Tactical Heist Vault on Zama FHEVM",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/twitter-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#07090C",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "VideoGame",
  name: "DEADFALL",
  description: DESCRIPTION,
  url: SITE_URL,
  image: `${SITE_URL}/og-image.png`,
  applicationCategory: "GameApplication",
  genre: ["Strategy", "Tactical", "Puzzle"],
  operatingSystem: "Web",
  gamePlatform: ["Web Browser", "Ethereum Sepolia", "Zama FHEVM"],
  playMode: ["SinglePlayer", "MultiPlayer"],
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans bg-[#07090C] text-[#F1F4F8] tactical-world-bg selection:bg-[#E5A00D]/28 selection:text-[#FEF3C7]">
        <a
          href="#vault-arena"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-[#E5A00D] focus:px-3 focus:py-1.5 focus:font-mono focus:text-xs focus:font-bold focus:text-[#07090C]"
        >
          Skip to vault board
        </a>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
