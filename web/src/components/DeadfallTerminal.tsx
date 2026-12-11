"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArenaBackdropCanvas } from "@/components/ArenaBackdropCanvas";
import { TopBar } from "@/components/TopBar";
import { VaultLobby } from "@/components/VaultLobby";
import { BreachBoard } from "@/components/BreachBoard";
import { ArchitectStudio } from "@/components/ArchitectStudio";
import { CiphertextXRayDrawer } from "@/components/CiphertextXRayDrawer";
import { FairnessAuditModal } from "@/components/FairnessAuditModal";
import {
  useChipBalanceHandle,
  useMyVaultRaids,
  useSepoliaWallet,
  useVaultActivity,
  useVaultHandles,
  useVaultList,
  type RaidRecordData,
} from "@/hooks/useDeadfallData";
import {
  createInitialSimVaults,
  executeRivalSimRaid,
  executeSimRaid,
  type SimRaidRecord,
  type SimVault,
} from "@/lib/simEngine";

export function DeadfallTerminal() {
  const { address } = useSepoliaWallet();
  const [playMode, setPlayMode] = useState<"sepolia" | "sim">("sepolia");
  const [activeTab, setActiveTab] = useState<"breach" | "architect">("breach");
  const [selectedVaultId, setSelectedVaultId] = useState<number | null>(null);
  const [xrayOpen, setXrayOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [shieldAccent, setShieldAccent] = useState(false);
  const [auditWinningRaid, setAuditWinningRaid] = useState<RaidRecordData | undefined>(undefined);
  const [intelVersion, setIntelVersion] = useState(0);

  // Instant Sim Range local state (bankroll persists across board generations!)
  const [simVaults, setSimVaults] = useState<SimVault[]>(() => createInitialSimVaults());
  const [simGeneration, setSimGeneration] = useState(0);
  const [selectedSimId, setSelectedSimId] = useState<number>(0);
  const [simBalance, setSimBalance] = useState<number>(500);

  const isSepoliaMode = playMode === "sepolia";
  const {
    data: vaults = [],
    isLoading: vaultsLoading,
    isError: vaultsError,
    refetch: refetchVaults,
  } = useVaultList(isSepoliaMode);

  useEffect(() => {
    if (selectedVaultId === null && vaults.length > 0) {
      const nowSec = Math.floor(Date.now() / 1000);
      const firstLive =
        vaults.find((v) => v.status === 0 && v.expiresAt > nowSec) ??
        vaults.find((v) => v.status === 0);
      setSelectedVaultId(firstLive ? firstLive.id : vaults[0]!.id);
    }
  }, [vaults, selectedVaultId]);

  const selectedVault = useMemo(
    () => vaults.find((v) => v.id === selectedVaultId) ?? null,
    [vaults, selectedVaultId],
  );

  const selectedSimVault = useMemo(
    () => simVaults.find((v) => v.id === selectedSimId) ?? simVaults[0]!,
    [simVaults, selectedSimId],
  );

  const { data: vaultHandles } = useVaultHandles(
    isSepoliaMode && selectedVault ? selectedVault.id : null,
    isSepoliaMode,
  );
  const { data: vaultActivity = [] } = useVaultActivity(
    isSepoliaMode && selectedVault ? selectedVault.id : null,
    isSepoliaMode,
  );
  const { data: myRaids = [], refetch: refetchRaids } = useMyVaultRaids(
    isSepoliaMode && selectedVault ? selectedVault.id : null,
    address,
  );
  const { data: balanceHandle } = useChipBalanceHandle(isSepoliaMode ? address : undefined);

  function handleOpenAudit(winningRaid?: RaidRecordData) {
    setAuditWinningRaid(winningRaid);
    setAuditOpen(true);
  }

  function handleExecuteSimRaid(
    steps: number[],
    useShield: boolean,
  ): SimRaidRecord | { error: string } {
    const res = executeSimRaid(selectedSimVault, steps, useShield, simBalance);
    if ("error" in res) return res;
    setSimVaults((prev) => prev.map((v) => (v.id === res.nextVault.id ? res.nextVault : v)));
    setSimBalance(res.nextBalance);
    return res.record;
  }

  function handleExecuteRivalSimRaid(): SimRaidRecord | { error: string } {
    const res = executeRivalSimRaid(selectedSimVault);
    if ("error" in res) return res;
    setSimVaults((prev) => prev.map((v) => (v.id === res.nextVault.id ? res.nextVault : v)));
    return res.record;
  }

  function handleResetSim() {
    setSimVaults(createInitialSimVaults());
    setSimGeneration((g) => g + 1);
    setSelectedSimId(0);
    setSimBalance((b) => (b < 10 ? 500 : b));
    toast.success("Fresh encrypted Sim Range boards generated (bankroll preserved).");
  }

  function handleNextSimVault() {
    const nextOpen = simVaults.find((v) => !v.cracked && v.id !== selectedSimId);
    if (nextOpen) {
      setSelectedSimId(nextOpen.id);
    } else {
      handleResetSim();
    }
  }

  function handleSimReload() {
    setSimBalance((b) => b + 500);
    toast.success("+500 Sim dCHIP credited");
  }

  const canvasAccent: "default" | "shield" | "audited" | "architect" =
    playMode === "sepolia" && activeTab === "architect"
      ? "architect"
      : shieldAccent
        ? "shield"
        : (playMode === "sim" ? selectedSimVault.cracked : selectedVault?.status === 3)
          ? "audited"
          : "default";

  return (
    <div className="relative flex min-h-[100dvh] flex-col">
      <ArenaBackdropCanvas accentMode={canvasAccent} />

      <div className="relative z-10 flex min-h-[100dvh] flex-col">
        <TopBar
          playMode={playMode}
          onSelectPlayMode={(m) => {
            setPlayMode(m);
            if (m === "sim") setActiveTab("breach");
          }}
          simBalance={simBalance}
          onSimReload={handleSimReload}
          xrayOpen={xrayOpen}
          onToggleXray={() => setXrayOpen((v) => !v)}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          walletModalOpen={walletModalOpen}
          onWalletModalOpenChange={setWalletModalOpen}
        />

        <main
          id="vault-arena"
          className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col justify-start px-3 py-2 sm:px-5 lg:justify-center lg:py-3"
        >
          <AnimatePresence mode="wait" initial={false}>
            {playMode === "sepolia" && activeTab === "architect" ? (
              <motion.div
                key="architect-stage"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4, filter: "blur(3px)" }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              >
                <ArchitectStudio
                  balanceHandle={balanceHandle}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onVaultCreated={(newId) => {
                    if (newId !== undefined) setSelectedVaultId(newId);
                    setActiveTab("breach");
                  }}
                />
              </motion.div>
            ) : (
              <motion.div
                key="cockpit-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, filter: "blur(3px)" }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[260px_1fr_325px] lg:gap-5"
              >
                <VaultLobby
                  playMode={playMode}
                  vaults={vaults}
                  simVaults={simVaults}
                  isLoading={vaultsLoading}
                  selectedVaultId={selectedVaultId}
                  selectedSimId={selectedSimId}
                  walletAddress={address}
                  intelVersion={intelVersion}
                  onSelectVault={(id) => {
                    setSelectedVaultId(id);
                    setActiveTab("breach");
                  }}
                  onSelectSimVault={(id) => setSelectedSimId(id)}
                  onResetSim={handleResetSim}
                />

                <BreachBoard
                  playMode={playMode}
                  vault={selectedVault}
                  vaultsError={vaultsError}
                  onRetryVaults={() => void refetchVaults()}
                  vaultHandles={vaultHandles}
                  vaultActivity={vaultActivity}
                  myRaids={myRaids}
                  onRefetchRaids={refetchRaids}
                  onIntelSaved={() => setIntelVersion((v) => v + 1)}
                  balanceHandle={balanceHandle}
                  simVault={selectedSimVault}
                  simBalance={simBalance}
                  simGeneration={simGeneration}
                  hasMoreOpenSimVaults={simVaults.some((v) => !v.cracked && v.id !== selectedSimId)}
                  onExecuteSimRaid={handleExecuteSimRaid}
                  onExecuteRivalRaid={handleExecuteRivalSimRaid}
                  onNextSimVault={handleNextSimVault}
                  onSimReload={handleSimReload}
                  onSwitchToSim={() => setPlayMode("sim")}
                  onOpenWalletModal={() => setWalletModalOpen(true)}
                  onOpenXray={() => setXrayOpen(true)}
                  onOpenAudit={handleOpenAudit}
                  onShieldAccentChange={setShieldAccent}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      <CiphertextXRayDrawer
        open={xrayOpen}
        onClose={() => setXrayOpen(false)}
        playMode={playMode}
        vault={selectedVault}
        simVault={selectedSimVault}
        handles={vaultHandles}
        activity={vaultActivity}
        latestRaid={myRaids[0]}
        balanceHandle={balanceHandle}
      />

      <FairnessAuditModal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        vault={selectedVault}
        handles={vaultHandles}
        activity={vaultActivity}
        winningRaid={auditWinningRaid}
        onOpenWalletModal={() => setWalletModalOpen(true)}
      />
    </div>
  );
}
