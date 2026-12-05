"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAccount } from "wagmi";
import { TopBar } from "@/components/TopBar";
import { VaultLobby } from "@/components/VaultLobby";
import { BreachBoard } from "@/components/BreachBoard";
import { ArchitectStudio } from "@/components/ArchitectStudio";
import { CiphertextXRayDrawer } from "@/components/CiphertextXRayDrawer";
import { FairnessAuditModal } from "@/components/FairnessAuditModal";
import {
  useChipBalanceHandle,
  useMyVaultRaids,
  useVaultHandles,
  useVaultList,
  type RaidRecordData,
} from "@/hooks/useDeadfallData";

export function DeadfallTerminal() {
  const { address } = useAccount();
  const [activeTab, setActiveTab] = useState<"breach" | "architect">("breach");
  const [selectedVaultId, setSelectedVaultId] = useState<number | null>(null);
  const [xrayOpen, setXrayOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditWinningRaid, setAuditWinningRaid] = useState<RaidRecordData | undefined>(undefined);

  const { data: vaults = [], isLoading: vaultsLoading } = useVaultList();

  useEffect(() => {
    if (selectedVaultId === null && vaults.length > 0) {
      const firstActive = vaults.find((v) => v.status === 0);
      setSelectedVaultId(firstActive ? firstActive.id : vaults[0]!.id);
    }
  }, [vaults, selectedVaultId]);

  const selectedVault = useMemo(
    () => vaults.find((v) => v.id === selectedVaultId) ?? null,
    [vaults, selectedVaultId],
  );

  const { data: vaultHandles } = useVaultHandles(selectedVault ? selectedVault.id : null);
  const { data: myRaids = [] } = useMyVaultRaids(
    selectedVault ? selectedVault.id : null,
    address,
  );
  const { data: balanceHandle } = useChipBalanceHandle(address);

  function handleOpenAudit(winningRaid?: RaidRecordData) {
    setAuditWinningRaid(winningRaid);
    setAuditOpen(true);
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <TopBar
        xrayOpen={xrayOpen}
        onToggleXray={() => setXrayOpen((v) => !v)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
      />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3.5 px-4 py-3.5 sm:px-6">
        {/* Compact Tactical Mission Selector Rail */}
        <VaultLobby
          vaults={vaults}
          isLoading={vaultsLoading}
          selectedVaultId={selectedVaultId}
          walletAddress={address}
          onSelectVault={(id) => {
            setSelectedVaultId(id);
            setActiveTab("breach");
          }}
          onOpenArchitect={() => setActiveTab("architect")}
        />

        {/* Hero Arena Stage */}
        <AnimatePresence mode="wait" initial={false}>
          {activeTab === "breach" ? (
            <motion.div
              key="breach-stage"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4, filter: "blur(3px)" }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              <BreachBoard vault={selectedVault} onOpenAudit={handleOpenAudit} />
            </motion.div>
          ) : (
            <motion.div
              key="architect-stage"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4, filter: "blur(3px)" }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              <ArchitectStudio
                onVaultCreated={(newId) => {
                  if (newId !== undefined) setSelectedVaultId(newId);
                  setActiveTab("breach");
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <CiphertextXRayDrawer
        open={xrayOpen}
        onClose={() => setXrayOpen(false)}
        vault={selectedVault}
        handles={vaultHandles}
        latestRaid={myRaids[0]}
        balanceHandle={balanceHandle}
      />

      <FairnessAuditModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        vault={selectedVault}
        handles={vaultHandles}
        winningRaid={auditWinningRaid}
      />
    </div>
  );
}
