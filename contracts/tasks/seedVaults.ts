import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia as viemSepolia } from "viem/chains";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { createConfig as createZamaViemConfig } from "@zama-fhe/sdk/viem";
import { node as nodeRelayer } from "@zama-fhe/sdk/node";
import { sepolia as fheSepolia } from "@zama-fhe/sdk/chains";

const DCHIP = 1_000_000n;
const THIRTY_DAYS = 30n * 24n * 3600n;

function bit(tile: number): bigint {
  return 1n << BigInt(tile);
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function retry<T>(label: string, fn: () => Promise<T>, attempts = 14, delayMs = 8000): Promise<T> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      console.log(`    [retry ${i}/${attempts}] ${label} pending coprocessor/KMS...`);
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

/** Handles EIP-7702 1-in-flight-tx RPC propagation lag cleanly on load-balanced Sepolia RPCs. */
async function sendTx<T extends { wait: (confirmations?: number) => Promise<unknown>; hash: string }>(
  label: string,
  fn: () => Promise<T>,
  isSepolia: boolean,
): Promise<{ tx: T; receipt: Awaited<ReturnType<T["wait"]>> }> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const tx = await fn();
      const receipt = (await tx.wait(1)) as Awaited<ReturnType<T["wait"]>>;
      if (isSepolia) await sleep(2200);
      return { tx, receipt };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        isSepolia &&
        (msg.includes("in-flight") || msg.includes("nonce") || msg.includes("underpriced"))
      ) {
        console.log(`    [tx-retry ${attempt}/6] ${label}: ${msg.slice(0, 80)}`);
        await sleep(3500);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function main() {
  const { ethers, fhevm, networkName } = await network.create();
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  if (!deployer) {
    throw new Error("No deployer account configured.");
  }

  let chipAddress = process.env.CHIP_ADDRESS || "";
  let deadfallAddress = process.env.DEADFALL_ADDRESS || "";

  if (!chipAddress || !deadfallAddress) {
    const manifestPath = path.resolve(process.cwd(), "deployments", `${networkName}.json`);
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      chipAddress = manifest.contracts.DeadfallChip;
      deadfallAddress = manifest.contracts.Deadfall;
    } else if (fhevm.isCleartext) {
      const c = await ethers.deployContract("DeadfallChip", [], deployer);
      await c.waitForDeployment();
      chipAddress = await c.getAddress();
      const d = await ethers.deployContract("Deadfall", [chipAddress], deployer);
      await d.waitForDeployment();
      deadfallAddress = await d.getAddress();
    } else {
      throw new Error(`Deployment manifest not found at ${manifestPath}. Run deploy:sepolia first.`);
    }
  }

  console.log(`\n[DEADFALL SEED] Network: ${networkName}`);
  console.log(`[DEADFALL SEED] DeadfallChip: ${chipAddress}`);
  console.log(`[DEADFALL SEED] Deadfall:     ${deadfallAddress}`);

  const chip = await ethers.getContractAt("DeadfallChip", chipAddress, deployer);
  const deadfall = await ethers.getContractAt("Deadfall", deadfallAddress, deployer);

  // Build real Zama SDK client when running against Sepolia testnet
  let zamaSdk: ZamaSDK | undefined;
  if (!fhevm.isCleartext) {
    const rpcUrl = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
    const rawPk = (process.env.SEPOLIA_PRIVATE_KEY || "").trim();
    if (!rawPk) throw new Error("SEPOLIA_PRIVATE_KEY required for Sepolia seeding.");
    const pk = (rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as Hex;
    const account = privateKeyToAccount(pk);
    const publicClient = createPublicClient({ chain: viemSepolia, transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, chain: viemSepolia, transport: http(rpcUrl) });
    const chainCfg = { ...fheSepolia, network: rpcUrl };
    zamaSdk = new ZamaSDK(
      createZamaViemConfig({
        chains: [chainCfg],
        publicClient,
        walletClient,
        storage: memoryStorage,
        relayers: { [fheSepolia.id]: nodeRelayer() },
      }),
    );
  }

  async function encryptValues(
    userAddress: string,
    values: Array<{ type: "euint16"; value: bigint } | { type: "ebool"; value: boolean }>,
  ): Promise<{ encryptedValues: Hex[]; inputProof: Hex }> {
    if (fhevm.isCleartext) {
      const res = await fhevm.client.encryptValues({
        values,
        contractAddress: deadfallAddress as Address,
        userAddress: userAddress as Address,
      });
      return {
        encryptedValues: [...res.encryptedValues] as Hex[],
        inputProof: res.inputProof as Hex,
      };
    }
    const res = await zamaSdk!.encrypt({
      values,
      contractAddress: deadfallAddress as Address,
      userAddress: userAddress as Address,
    });
    return {
      encryptedValues: [...res.encryptedValues] as Hex[],
      inputProof: res.inputProof as Hex,
    };
  }

  async function publicDecryptWithProof(handles: Hex[]): Promise<{
    clearValues: Array<bigint | boolean>;
    decryptionProof: Hex;
  }> {
    if (fhevm.isCleartext) {
      const res = await fhevm.client.decryptPublicValuesWithSignatures({
        encryptedValues: handles,
      });
      return {
        clearValues: res.clearValues.map((v) => v.value as bigint | boolean),
        decryptionProof: res.checkSignaturesArgs.decryptionProof as Hex,
      };
    }
    const res = await retry("publicDecrypt", () =>
      zamaSdk!.decryption.decryptPublicValues(handles),
    );
    return {
      clearValues: handles.map((h) => res.clearValues[h] as bigint | boolean),
      decryptionProof: res.decryptionProof as Hex,
    };
  }

  const isSepolia = !fhevm.isCleartext;
  // Distinct raider wallet for Architect vault #3 (v3 blocks CreatorCannotRaidArchitectVault)
  let raiderSigner = signers[1];
  let ephemeralRaider = false;
  if (!raiderSigner) {
    raiderSigner = ethers.Wallet.createRandom().connect(ethers.provider) as unknown as typeof deployer;
    ephemeralRaider = true;
    console.log(`\n[DEADFALL SEED] Provisioning ephemeral showcase raider: ${raiderSigner.address}`);
    await sendTx(
      "fund ephemeral raider",
      () =>
        deployer.sendTransaction({
          to: raiderSigner!.address,
          value: ethers.parseEther("0.005"),
        }),
      isSepolia,
    );
  }

  const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
  const existingAuditId = process.env.AUDIT_EXISTING_VAULT_ID?.trim();
  let auditVaultId: bigint;

  try {
    if (existingAuditId !== undefined && existingAuditId !== "") {
      auditVaultId = BigInt(existingAuditId);
      console.log(`\nResuming audit showcase raids + KMS verification on Vault #${auditVaultId}...`);
    } else {
      // 1. Mint 1,500 dCHIP (3 faucet claims) and approve Deadfall as operator
      console.log("\n1/6 Minting dCHIP and approving Deadfall operator...");
      for (let i = 0; i < 3; i++) {
        await sendTx(`faucet #${i + 1}`, () => chip.faucet(), isSepolia);
      }
      await sendTx("setOperator(deployer)", () => chip.setOperator(deadfallAddress, expiry), isSepolia);

      // 2. Seed 3 Live Genesis Vaults (30-day duration so they remain active throughout judging)
      const genesisConfigs = [
        { name: "01 · CITADEL", entryFee: 10n * DCHIP, seedPot: 100n * DCHIP },
        { name: "02 · MERIDIAN", entryFee: 25n * DCHIP, seedPot: 250n * DCHIP },
        { name: "03 · BLACKBOX", entryFee: 50n * DCHIP, seedPot: 500n * DCHIP },
      ];

      console.log("2/6 Spawning 3 live Genesis Vaults (on-chain FHE RNG, 30d window)...");
      let blackboxId = 2n;
      for (let idx = 0; idx < genesisConfigs.length; idx++) {
        const cfg = genesisConfigs[idx]!;
        const { tx, receipt } = await sendTx(
          `createGenesisVault ${cfg.name}`,
          () => deadfall.createGenesisVault(cfg.entryFee, cfg.seedPot, THIRTY_DAYS),
          isSepolia,
        );
        const rec = receipt as { logs: Array<{ topics: readonly string[] }> };
        const createdTopic = deadfall.interface.getEvent("VaultCreated").topicHash;
        const log = rec.logs.find((l) => l.topics[0] === createdTopic);
        const vid = log ? BigInt(log.topics[1]!) : (await deadfall.vaultCount()) - 1n;
        if (idx === 2) blackboxId = vid;
        console.log(`    Created ${cfg.name} (id=#${vid}, tx: ${tx.hash})`);
      }

      // 3. Execute 2 perimeter-only showcase raids on 03 · BLACKBOX so X-Ray shows live handle mutations
      //    while guaranteeing the inner 2x2 Core stays uncracked and playable for judges!
      console.log(`3/6 Executing 2 encrypted perimeter showcase raids on 03 · BLACKBOX (id=#${blackboxId})...`);
      const bbRaid0 = await encryptValues(deployer.address, [
        { type: "euint16", value: bit(0) }, // A1 -> B1 -> C1 -> D1 (100% perimeter)
        { type: "euint16", value: bit(1) },
        { type: "euint16", value: bit(2) },
        { type: "euint16", value: bit(3) },
        { type: "ebool", value: false },
      ]);
      const { tx: bbTx0 } = await sendTx(
        "BLACKBOX Raid #0",
        () =>
          deadfall.raidVault(
            blackboxId,
            [
              bbRaid0.encryptedValues[0]!,
              bbRaid0.encryptedValues[1]!,
              bbRaid0.encryptedValues[2]!,
              bbRaid0.encryptedValues[3]!,
            ],
            bbRaid0.encryptedValues[4]!,
            bbRaid0.inputProof,
          ),
        isSepolia,
      );
      console.log(`    BLACKBOX Raid #0 (tx: ${bbTx0.hash})`);

      const bbRaid1 = await encryptValues(deployer.address, [
        { type: "euint16", value: bit(15) }, // D4 -> C4 -> B4 -> A4 (100% perimeter + Aegis Shield)
        { type: "euint16", value: bit(14) },
        { type: "euint16", value: bit(13) },
        { type: "euint16", value: bit(12) },
        { type: "ebool", value: true },
      ]);
      const { tx: bbTx1 } = await sendTx(
        "BLACKBOX Raid #1",
        () =>
          deadfall.raidVault(
            blackboxId,
            [
              bbRaid1.encryptedValues[0]!,
              bbRaid1.encryptedValues[1]!,
              bbRaid1.encryptedValues[2]!,
              bbRaid1.encryptedValues[3]!,
            ],
            bbRaid1.encryptedValues[4]!,
            bbRaid1.inputProof,
          ),
        isSepolia,
      );
      console.log(`    BLACKBOX Raid #1 (tx: ${bbTx1.hash})`);

      // 4. Seed 04 · ARCHIVE (Architect Vault) -> distinct raider runs Raid #0 (disarms A1) + Raid #1 (cracks C3)
      console.log("4/6 Creating 04 · ARCHIVE Architect Vault (30d window)...");
      const encBoard = await encryptValues(deployer.address, [
        { type: "euint16", value: bit(10) }, // Core at tile 10 (C3)
        { type: "euint16", value: bit(0) },  // Trap 1 at tile 0 (A1 — will be disarmed)
        { type: "euint16", value: bit(1) },  // Trap 2 at tile 1 (B1)
        { type: "euint16", value: bit(6) },  // Trap 3 at tile 6 (C2)
        { type: "euint16", value: bit(9) },  // Trap 4 at tile 9 (B3)
        { type: "euint16", value: bit(14) }, // Trap 5 at tile 14 (C4)
      ]);
      const { tx: archTx, receipt: archRecRaw } = await sendTx(
        "createArchitectVault",
        () =>
          deadfall.createArchitectVault(
            encBoard.encryptedValues[0]!,
            [
              encBoard.encryptedValues[1]!,
              encBoard.encryptedValues[2]!,
              encBoard.encryptedValues[3]!,
              encBoard.encryptedValues[4]!,
              encBoard.encryptedValues[5]!,
            ],
            encBoard.inputProof,
            10n * DCHIP,
            150n * DCHIP,
            THIRTY_DAYS,
          ),
        isSepolia,
      );
      const createReceipt = archRecRaw as { logs: Array<{ topics: readonly string[] }> };
      const createdTopic = deadfall.interface.getEvent("VaultCreated").topicHash;
      const createdLog = createReceipt.logs.find((l) => l.topics[0] === createdTopic);
      auditVaultId = createdLog ? BigInt(createdLog.topics[1]!) : (await deadfall.vaultCount()) - 1n;
      console.log(`    Created 04 · ARCHIVE (id=#${auditVaultId}, tx: ${archTx.hash})`);
    }

    // Mint dCHIP & authorize operator for the distinct raider
    console.log(`    Authorizing distinct raider (${raiderSigner.address}) for 04 · ARCHIVE raids...`);
    await sendTx("raider faucet", () => chip.connect(raiderSigner!).faucet(), isSepolia);
    await sendTx(
      "raider setOperator",
      () => chip.connect(raiderSigner!).setOperator(deadfallAddress, expiry),
      isSepolia,
    );

    // Raid 0: step on tile 0 trap -> disarms tile 0 trap, dies on step 0
    const encLoseRaid = await encryptValues(raiderSigner.address, [
      { type: "euint16", value: bit(0) },
      { type: "euint16", value: bit(4) },
      { type: "euint16", value: bit(5) },
      { type: "euint16", value: bit(6) },
      { type: "ebool", value: false },
    ]);
    const { tx: loseTx } = await sendTx(
      "ARCHIVE Raid #0",
      () =>
        deadfall.connect(raiderSigner!).raidVault(
          auditVaultId,
          [
            encLoseRaid.encryptedValues[0]!,
            encLoseRaid.encryptedValues[1]!,
            encLoseRaid.encryptedValues[2]!,
            encLoseRaid.encryptedValues[3]!,
          ],
          encLoseRaid.encryptedValues[4]!,
          encLoseRaid.inputProof,
        ),
      isSepolia,
    );
    console.log(`    ARCHIVE Raid #0 disarm A1 (tx: ${loseTx.hash})`);

    // Raid 1: 15 (D4) -> 11 (D3) -> 10 (C3 CORE!) -> 6 (trap untouched post-win)
    const encWinRaid = await encryptValues(raiderSigner.address, [
      { type: "euint16", value: bit(15) },
      { type: "euint16", value: bit(11) },
      { type: "euint16", value: bit(10) },
      { type: "euint16", value: bit(6) },
      { type: "ebool", value: false },
    ]);
    const { tx: winTx } = await sendTx(
      "ARCHIVE Raid #1",
      () =>
        deadfall.connect(raiderSigner!).raidVault(
          auditVaultId,
          [
            encWinRaid.encryptedValues[0]!,
            encWinRaid.encryptedValues[1]!,
            encWinRaid.encryptedValues[2]!,
            encWinRaid.encryptedValues[3]!,
          ],
          encWinRaid.encryptedValues[4]!,
          encWinRaid.inputProof,
        ),
      isSepolia,
    );
    console.log(`    ARCHIVE Winning Raid (tx: ${winTx.hash})`);

    const preSummary = await deadfall.getVaultSummary(auditVaultId);
    const winningRaidId = BigInt(preSummary.raidCount) - 1n;

    // 5. Finalize Crack with KMS signature
    console.log(`5/6 Finalizing crack (raid #${winningRaidId}) via KMS public decryption + FHE.checkSignatures...`);
    const winRec = await retry("getRaidRecord", () => deadfall.getRaidRecord(auditVaultId, winningRaidId));
    const winDecrypt = await publicDecryptWithProof([winRec.won as Hex]);
    const clearWon = Boolean(winDecrypt.clearValues[0]);
    if (!clearWon) throw new Error("Expected winning raid to decrypt to true!");

    const { tx: finalizeTx } = await sendTx(
      "finalizeCrack",
      () =>
        deadfall.finalizeCrack(
          auditVaultId,
          winningRaidId,
          clearWon,
          winDecrypt.decryptionProof,
        ),
      isSepolia,
    );
    console.log(`    finalizeCrack (tx: ${finalizeTx.hash})`);

    // 6. Verify Vault Audit with KMS signature
    console.log("6/6 Verifying 4x4 board truth map on-chain (verifyVaultAudit)...");
    const handles = await deadfall.getVaultHandles(auditVaultId);
    const sameMasks = handles.initialTrapMask === handles.trapMask;
    const auditDecrypt = await publicDecryptWithProof(
      sameMasks
        ? [handles.initialTrapMask as Hex, handles.coreMask as Hex]
        : [handles.initialTrapMask as Hex, handles.trapMask as Hex, handles.coreMask as Hex],
    );
    const clearInitial = Number(auditDecrypt.clearValues[0]);
    const clearRemaining = sameMasks ? clearInitial : Number(auditDecrypt.clearValues[1]);
    const clearCore = Number(auditDecrypt.clearValues[auditDecrypt.clearValues.length - 1]);

    const { tx: auditTx } = await sendTx(
      "verifyVaultAudit",
      () =>
        deadfall.verifyVaultAudit(
          auditVaultId,
          clearInitial,
          clearRemaining,
          clearCore,
          auditDecrypt.decryptionProof,
        ),
      isSepolia,
    );
    console.log(`    verifyVaultAudit (tx: ${auditTx.hash})`);

    const summary = await deadfall.getVaultSummary(auditVaultId);
    console.log(
      `\n[DEADFALL SEED COMPLETE] Total vaults: ${await deadfall.vaultCount()} | Audited Vault #${auditVaultId}: status=${summary.status}, winner=${summary.publicWinner}, initialTraps=0x${clearInitial.toString(16)}, remainingTraps=0x${clearRemaining.toString(16)}, core=0x${clearCore.toString(16)}`,
    );
  } finally {
    // Sweep any leftover Sepolia ETH back to deployer (80k gas covers EIP-7702 delegated receiver)
    if (ephemeralRaider && raiderSigner) {
      try {
        const leftover = await ethers.provider.getBalance(raiderSigner.address);
        const feeData = await ethers.provider.getFeeData();
        const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 2_000_000_000n;
        const gasLimit = 80_000n;
        const txFee = gasLimit * gasPrice;
        if (leftover > txFee * 2n) {
          const sweepTx = await raiderSigner.sendTransaction({
            to: deployer.address,
            value: leftover - txFee,
            gasLimit,
          });
          await sweepTx.wait();
          console.log(`    Swept leftover ${ethers.formatEther(leftover - txFee)} ETH back to deployer.`);
        }
      } catch (sweepErr) {
        console.log("    (Skipped ephemeral ETH sweep:", sweepErr instanceof Error ? sweepErr.message : sweepErr, ")");
      }
    }
    if (zamaSdk) {
      await zamaSdk.dispose();
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
