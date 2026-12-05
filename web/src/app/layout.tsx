import type { Metadata } from "next";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "DEADFALL — Confidential 4×4 Tactical Heist | Zama FHEVM",
  description:
    "Asynchronous confidential 4×4 heist game on Zama FHEVM (Sepolia). Encrypted boards, encrypted raid vectors, persistent mutating traps, selective per-raider ACL intel, and KMS-verified fairness audits.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans bg-[#05070B] text-slate-100 tactical-world-bg selection:bg-amber-400/30 selection:text-amber-100">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
