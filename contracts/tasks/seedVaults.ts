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
const FOURTEEN_DAYS = 14n * 24n * 3600n;

function bit(tile: number): bigint {
  return 1n << BigInt(tile);
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function retry<T>(label: string, fn: () => Promise<T>, attempts = 12, delayMs = 8000): Promise<T> {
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

async function main() {
  const { ethers, fhevm, networkName } = await network.create();
  const [deployer] = await ethers.getSigners();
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
      // Allow local self-contained smoke test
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
    values: Array<{ type: "euint16"; value: bigint } | { type: "ebool"; value: boolean }>,
  ): Promise<{ encryptedValues: Hex[]; inputProof: Hex }> {
    if (fhevm.isCleartext) {
      const res = await fhevm.client.encryptValues({
        values,
        contractAddress: deadfallAddress as Address,
        userAddress: deployer.address as Address,
      });
      return {
        encryptedValues: [...res.encryptedValues] as Hex[],
        inputProof: res.inputProof as Hex,
      };
    }
    const res = await zamaSdk!.encrypt({
      values,
      contractAddress: deadfallAddress as Address,
      userAddress: deployer.address as Address,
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

  const existingAuditId = process.env.AUDIT_EXISTING_VAULT_ID?.trim();
  let auditVaultId: bigint;

  if (existingAuditId !== undefined && existingAuditId !== "") {
    auditVaultId = BigInt(existingAuditId);
    console.log(`\nResuming audit showcase raids + KMS verification on Vault #${auditVaultId}...`);
  } else {
    // 1. Mint 1,500 dCHIP (3 faucet claims) and approve Deadfall as operator
    console.log("\n1/5 Minting dCHIP and approving Deadfall operator...");
    for (let i = 0; i < 3; i++) {
      await (await chip.faucet()).wait();
    }
    const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
    await (await chip.setOperator(deadfallAddress, expiry)).wait();

    // 2. Seed 3 Live Genesis Vaults
    const genesisConfigs = [
      { name: "Genesis #0 (Rookie)", entryFee: 10n * DCHIP, seedPot: 100n * DCHIP },
      { name: "Genesis #1 (Shadow)", entryFee: 25n * DCHIP, seedPot: 250n * DCHIP },
      { name: "Genesis #2 (Black-Site)", entryFee: 50n * DCHIP, seedPot: 500n * DCHIP },
    ];

    console.log("2/5 Spawning 3 live Genesis Vaults (on-chain FHE RNG)...");
    for (const cfg of genesisConfigs) {
      const tx = await deadfall.createGenesisVault(cfg.entryFee, cfg.seedPot, FOURTEEN_DAYS);
      await tx.wait();
      console.log(`    Created ${cfg.name} (tx: ${tx.hash})`);
    }

    // 3. Seed 1 Architect Vault -> Raid 0 (disarms tile 0 trap) -> Raid 1 (cracks Core at tile 10)
    console.log("3/5 Creating Audit Showcase Architect Vault + executing 2 raids (1 trap disarm + 1 crack)...");
    const encBoard = await encryptValues([
      { type: "euint16", value: bit(10) }, // Core at tile 10
      { type: "euint16", value: bit(0) },  // Trap 1 at tile 0 (will be disarmed)
      { type: "euint16", value: bit(1) },  // Trap 2 at tile 1
      { type: "euint16", value: bit(6) },  // Trap 3 at tile 6
      { type: "euint16", value: bit(9) },  // Trap 4 at tile 9
      { type: "euint16", value: bit(14) }, // Trap 5 at tile 14
    ]);
    const createReceipt = await (
      await deadfall.createArchitectVault(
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
        FOURTEEN_DAYS,
      )
    ).wait();
    const createdTopic = deadfall.interface.getEvent("VaultCreated").topicHash;
    const createdLog = createReceipt!.logs.find((l: { topics: readonly string[] }) => l.topics[0] === createdTopic);
    auditVaultId = createdLog ? BigInt(createdLog.topics[1]!) : (await deadfall.vaultCount()) - 1n;
  }

  // Raid 0: step on tile 0 trap -> disarms tile 0 trap, dies on step 0
  const encLoseRaid = await encryptValues([
    { type: "euint16", value: bit(0) },
    { type: "euint16", value: bit(4) },
    { type: "euint16", value: bit(5) },
    { type: "euint16", value: bit(6) },
    { type: "ebool", value: false },
  ]);
  await (
    await deadfall.raidVault(
      auditVaultId,
      [
        encLoseRaid.encryptedValues[0]!,
        encLoseRaid.encryptedValues[1]!,
        encLoseRaid.encryptedValues[2]!,
        encLoseRaid.encryptedValues[3]!,
      ],
      encLoseRaid.encryptedValues[4]!,
      encLoseRaid.inputProof,
    )
  ).wait();

  // Raid 1: 15 (perimeter) -> 11 (perimeter safe) -> 10 (CORE!) -> 6 (trap untouched post-win)
  const encWinRaid = await encryptValues([
    { type: "euint16", value: bit(15) },
    { type: "euint16", value: bit(11) },
    { type: "euint16", value: bit(10) },
    { type: "euint16", value: bit(6) },
    { type: "ebool", value: false },
  ]);
  await (
    await deadfall.raidVault(
      auditVaultId,
      [
        encWinRaid.encryptedValues[0]!,
        encWinRaid.encryptedValues[1]!,
        encWinRaid.encryptedValues[2]!,
        encWinRaid.encryptedValues[3]!,
      ],
      encWinRaid.encryptedValues[4]!,
      encWinRaid.inputProof,
    )
  ).wait();

  // 4. Finalize Crack with KMS signature
  console.log("4/5 Finalizing crack via KMS public decryption + FHE.checkSignatures...");
  const winRec = await retry("getRaidRecord", () => deadfall.getRaidRecord(auditVaultId, 1));
  const winDecrypt = await publicDecryptWithProof([winRec.won as Hex]);
  const clearWon = Boolean(winDecrypt.clearValues[0]);
  if (!clearWon) throw new Error("Expected winning raid to decrypt to true!");

  await (
    await deadfall.finalizeCrack(auditVaultId, 1, clearWon, winDecrypt.decryptionProof)
  ).wait();

  // 5. Verify Vault Audit with KMS signature
  console.log("5/5 Verifying 4x4 board truth map on-chain (verifyVaultAudit)...");
  const handles = await deadfall.getVaultHandles(auditVaultId);
  const auditDecrypt = await publicDecryptWithProof([
    handles.initialTrapMask as Hex,
    handles.trapMask as Hex,
    handles.coreMask as Hex,
  ]);
  const clearInitial = Number(auditDecrypt.clearValues[0]);
  const clearRemaining = Number(auditDecrypt.clearValues[1]);
  const clearCore = Number(auditDecrypt.clearValues[2]);

  await (
    await deadfall.verifyVaultAudit(
      auditVaultId,
      clearInitial,
      clearRemaining,
      clearCore,
      auditDecrypt.decryptionProof,
    )
  ).wait();

  const summary = await deadfall.getVaultSummary(auditVaultId);
  console.log(
    `\n[DEADFALL SEED COMPLETE] Total vaults: ${await deadfall.vaultCount()} | Audited Vault #${auditVaultId}: status=${summary.status}, initialTraps=0x${clearInitial.toString(16)}, remainingTraps=0x${clearRemaining.toString(16)}, core=0x${clearCore.toString(16)}`,
  );

  if (zamaSdk) {
    await zamaSdk.dispose();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
