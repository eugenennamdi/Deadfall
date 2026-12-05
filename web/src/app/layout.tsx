import type { Metadata } from "next";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "DEADFALL — Confidential 4×4 Heist Terminal | Zama FHEVM",
  description:
    "Asynchronous confidential 4×4 heist protocol on Zama FHEVM (Sepolia). Encrypted boards, encrypted raid paths, persistent mutating traps, selective per-raider ACL intel, and KMS-verified fairness audits.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans bg-[#080A0F] text-slate-100 tactical-grid-bg selection:bg-emerald-500/30 selection:text-emerald-200">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
