"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { WagmiProvider, createConfig as createWagmiConfig, fallback, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { sepolia } from "wagmi/chains";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { indexedDBStorage } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { sepolia as fheSepolia, type FheChain } from "@zama-fhe/sdk/chains";

const CUSTOM_RPC = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim();
const DEFAULT_RPCS = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://1rpc.io/sepolia",
  "https://sepolia.drpc.org",
];
const RPC_LIST = Array.from(new Set([...(CUSTOM_RPC ? [CUSTOM_RPC] : []), ...DEFAULT_RPCS]));
const PRIMARY_RPC = RPC_LIST[0]!;

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://playdeadfall.vercel.app";
const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim();

const sepoliaTransport = fallback(
  RPC_LIST.map((url) => http(url, { timeout: 12_000, retryCount: 1 })),
  { rank: false },
);

export const wagmiConfig = createWagmiConfig({
  chains: [sepolia],
  multiInjectedProviderDiscovery: true,
  connectors: [
    injected(),
    ...(WC_PROJECT_ID
      ? [
          walletConnect({
            projectId: WC_PROJECT_ID,
            showQrModal: true,
            qrModalOptions: {
              themeMode: "dark",
              themeVariables: {
                "--wcm-accent-color": "#E5A00D",
                "--wcm-background-color": "#07090C",
              },
            },
            metadata: {
              name: "DEADFALL",
              description: "Confidential 4×4 Tactical Heist on Zama FHEVM (Sepolia)",
              url: SITE_URL,
              icons: [`${SITE_URL}/icons/icon-512.png`],
            },
          }),
        ]
      : []),
  ],
  transports: {
    [sepolia.id]: sepoliaTransport,
  },
  ssr: true,
});

const deadfallSepoliaFhe = {
  ...fheSepolia,
  network: PRIMARY_RPC,
} as const satisfies FheChain;

function buildZamaConfig() {
  return createZamaConfig({
    wagmiConfig,
    chains: [deadfallSepoliaFhe],
    relayers: {
      [deadfallSepoliaFhe.id]: web(),
    },
    storage: indexedDBStorage,
    permitStorage: indexedDBStorage,
  });
}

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

  // Scoped per provider mount so React 19 Strict Mode never reuses a disposed SDK instance.
  const [zamaConfig] = useState(() => buildZamaConfig());

  return (
    <MotionConfig reducedMotion="user">
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <ZamaProvider config={zamaConfig}>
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
          </ZamaProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </MotionConfig>
  );
}
