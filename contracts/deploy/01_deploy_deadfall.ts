import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";

async function main() {
  const { ethers, networkName } = await network.create();
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account configured. Check SEPOLIA_PRIVATE_KEY in contracts/.env");
  }

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`\n[DEADFALL DEPLOY] Network: ${networkName}`);
  console.log(`[DEADFALL DEPLOY] Deployer: ${deployer.address}`);
  console.log(`[DEADFALL DEPLOY] Balance: ${ethers.formatEther(balance)} ETH\n`);

  let chipAddress = (process.env.REUSE_CHIP_ADDRESS || "").trim();
  if (chipAddress) {
    console.log(`1/2 Reusing existing DeadfallChip at: ${chipAddress}`);
  } else {
    console.log("1/2 Deploying DeadfallChip (ERC-7984 dCHIP)...");
    const chip = await ethers.deployContract("DeadfallChip", [], deployer);
    await chip.waitForDeployment();
    chipAddress = await chip.getAddress();
    console.log(`    DeadfallChip deployed at: ${chipAddress}`);
  }

  console.log("2/2 Deploying Deadfall (Core Encrypted Heist Engine)...");
  const deadfall = await ethers.deployContract("Deadfall", [chipAddress], deployer);
  await deadfall.waitForDeployment();
  const deadfallAddress = await deadfall.getAddress();
  console.log(`    Deadfall deployed at:     ${deadfallAddress}`);

  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const deployment = {
    network: networkName,
    chainId,
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      DeadfallChip: chipAddress,
      Deadfall: deadfallAddress,
    },
  };

  const outDir = path.resolve(process.cwd(), "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${networkName}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(deployment, null, 2)}\n`);

  console.log(`\nSaved deployment manifest to ${outPath}`);
  if (chainId === 11155111) {
    console.log(`\nEtherscan Links:`);
    console.log(`  DeadfallChip: https://sepolia.etherscan.io/address/${chipAddress}`);
    console.log(`  Deadfall:     https://sepolia.etherscan.io/address/${deadfallAddress}`);
    console.log(`\nVerify Commands:`);
    console.log(`  npx hardhat verify --network sepolia ${chipAddress}`);
    console.log(`  npx hardhat verify --network sepolia ${deadfallAddress} ${chipAddress}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
