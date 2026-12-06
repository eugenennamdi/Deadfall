"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { WagmiProvider, createConfig as createWagmiConfig, fallback, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { sepolia } from "wagmi/chains";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { indexedDBStorage } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { sepolia as fheSepolia, type FheChain } from "@zama-fhe/sdk/chains";
import { TooltipProvider } from "@/components/ui/tooltip";

const CUSTOM_RPC = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
const PRIMARY_RPC = CUSTOM_RPC || "https://ethereum-sepolia-rpc.publicnode.com";

const sepoliaTransport = fallback(
  [
    ...(CUSTOM_RPC ? [http(CUSTOM_RPC)] : []),
    http("https://ethereum-sepolia-rpc.publicnode.com"),
    http("https://sepolia.drpc.org"),
  ],
  { rank: false },
);

export const wagmiConfig = createWagmiConfig({
  chains: [sepolia],
  multiInjectedProviderDiscovery: true,
  connectors: [injected()],
  transports: {
    [sepolia.id]: sepoliaTransport,
  },
  ssr: true,
});

const deadfallSepoliaFhe = {
  ...fheSepolia,
  network: PRIMARY_RPC,
} as const satisfies FheChain;

// Zama Sepolia testnet relayer is open (no API key required).
const zamaConfig = createZamaConfig({
  wagmiConfig,
  chains: [deadfallSepoliaFhe],
  relayers: {
    [deadfallSepoliaFhe.id]: web(),
  },
  storage: indexedDBStorage,
  permitStorage: indexedDBStorage,
});

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 8_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <MotionConfig reducedMotion="user">
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <ZamaProvider config={zamaConfig}>
            <TooltipProvider>
              {children}
              <Toaster
                position="bottom-right"
                theme="dark"
                toastOptions={{
                  style: {
                    background: "#0C1017",
                    border: "1px solid rgba(241,244,248,0.12)",
                    borderRadius: "2px",
                    color: "#F1F4F8",
                    fontFamily: "var(--font-mono)",
                    fontSize: "12px",
                    boxShadow: "0 20px 50px -12px rgba(0,0,0,0.92)",
                  },
                }}
              />
            </TooltipProvider>
          </ZamaProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </MotionConfig>
  );
}
