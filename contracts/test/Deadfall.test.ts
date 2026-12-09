import { expect } from "chai";
import { network } from "hardhat";
import { ZeroHash } from "ethers";
import type { Hex } from "viem";

const { ethers, fhevm, networkHelpers } = await network.create();

const INNER_MASK = 0x0660;
const DCHIP = 1_000_000n; // 6 decimals
const FAUCET_AMOUNT = 500n * DCHIP;
const ENTRY_FEE = 10n * DCHIP;
const SHIELD_FEE = ENTRY_FEE / 2n;
const SEED_POT = 100n * DCHIP;
const DURATION = 3600n;

function bit(tile: number): bigint {
  return 1n << BigInt(tile);
}

function maskOf(tiles: number[]): number {
  return tiles.reduce((acc, t) => acc | (1 << t), 0);
}

function isOneHotNum(mask: number): boolean {
  return mask !== 0 && (mask & (mask - 1)) === 0;
}

describe("DEADFALL — Confidential 4x4 Heist Protocol", function () {
  async function deployFixture() {
    const [deployer, architect, raiderA, raiderB, brokeRaider] = await ethers.getSigners();

    const chip = await ethers.deployContract("DeadfallChip");
    await chip.waitForDeployment();
    const chipAddress = await chip.getAddress();

    const deadfall = await ethers.deployContract("Deadfall", [chipAddress]);
    await deadfall.waitForDeployment();
    const deadfallAddress = await deadfall.getAddress();

    const farFuture = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;

    return {
      chip,
      chipAddress,
      deadfall,
      deadfallAddress,
      deployer,
      architect,
      raiderA,
      raiderB,
      brokeRaider,
      farFuture,
    };
  }

  async function fundAndApprove(
    chip: Awaited<ReturnType<typeof deployFixture>>["chip"],
    deadfallAddress: string,
    signer: Awaited<ReturnType<typeof ethers.getSigners>>[number],
    expiry: number,
  ) {
    await (await chip.connect(signer).faucet()).wait();
    await (await chip.connect(signer).setOperator(deadfallAddress, expiry)).wait();
  }

  async function encryptArchitectBoard(
    contractAddress: string,
    userAddress: string,
    coreMask: bigint,
    trapMasks: [bigint, bigint, bigint, bigint, bigint],
  ) {
    const { encryptedValues, inputProof } = await fhevm.client.encryptValues({
      values: [
        { type: "euint16", value: coreMask },
        { type: "euint16", value: trapMasks[0] },
        { type: "euint16", value: trapMasks[1] },
        { type: "euint16", value: trapMasks[2] },
        { type: "euint16", value: trapMasks[3] },
        { type: "euint16", value: trapMasks[4] },
      ],
      contractAddress: contractAddress as Hex,
      userAddress: userAddress as Hex,
    });
    return {
      encCore: encryptedValues[0] as Hex,
      encTraps: [
        encryptedValues[1],
        encryptedValues[2],
        encryptedValues[3],
        encryptedValues[4],
        encryptedValues[5],
      ] as [Hex, Hex, Hex, Hex, Hex],
      inputProof: inputProof as Hex,
    };
  }

  async function encryptRaidInput(
    contractAddress: string,
    userAddress: string,
    stepMasks: [bigint, bigint, bigint, bigint],
    useShield: boolean,
  ) {
    const { encryptedValues, inputProof } = await fhevm.client.encryptValues({
      values: [
        { type: "euint16", value: stepMasks[0] },
        { type: "euint16", value: stepMasks[1] },
        { type: "euint16", value: stepMasks[2] },
        { type: "euint16", value: stepMasks[3] },
        { type: "ebool", value: useShield },
      ],
      contractAddress: contractAddress as Hex,
      userAddress: userAddress as Hex,
    });
    return {
      encSteps: [
        encryptedValues[0],
        encryptedValues[1],
        encryptedValues[2],
        encryptedValues[3],
      ] as [Hex, Hex, Hex, Hex],
      encUseShield: encryptedValues[4] as Hex,
      inputProof: inputProof as Hex,
    };
  }

  async function decryptBalance(
    chip: Awaited<ReturnType<typeof deployFixture>>["chip"],
    chipAddress: string,
    userAddress: string,
  ): Promise<bigint> {
    const handle = (await chip.confidentialBalanceOf(userAddress)) as Hex;
    if (handle === ZeroHash) return 0n;
    return fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: chipAddress,
      userAddress,
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Faucet + Operator + Genesis Spawn
  // ---------------------------------------------------------------------------
  it("1. Faucet + Operator + Genesis Spawn: zero-bias RNG, no core/trap overlap, zero human ACL", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, deployer, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, deployer, farFuture);

    const balBefore = await decryptBalance(chip, chipAddress, deployer.address);
    expect(balBefore).to.equal(FAUCET_AMOUNT);

    const tx = await deadfall
      .connect(deployer)
      .createGenesisVault(ENTRY_FEE, SEED_POT, DURATION);
    const receipt = await tx.wait();
    expect(receipt).to.not.be.null;

    // Verify HCU limits on Genesis creation
    const hcu = await fhevm.computeTransactionHCU(receipt!.hash);
    console.log(
      `    [HCU] createGenesisVault: global=${hcu.globalHCU.toLocaleString()} / 20,000,000 | depth=${hcu.maxHCUDepth.toLocaleString()} / 5,000,000 | gas=${receipt!.gasUsed.toLocaleString()}`,
    );
    expect(hcu.globalHCU).to.be.lessThan(20_000_000);
    expect(hcu.maxHCUDepth).to.be.lessThan(5_000_000);

    const summary = await deadfall.getVaultSummary(0);
    expect(summary.mode).to.equal(0n); // GENESIS
    expect(summary.status).to.equal(0n); // ACTIVE
    expect(summary.entryFee).to.equal(ENTRY_FEE);
    expect(summary.shieldFee).to.equal(SHIELD_FEE);

    const handles = await deadfall.getVaultHandles(0);
    expect(handles.trapMask).to.not.equal(ZeroHash);
    expect(handles.coreMask).to.not.equal(ZeroHash);
    expect(handles.potBalance).to.not.equal(ZeroHash);

    // Inspect cleartext DB (test-only oracle) to assert cryptographic invariants
    const clearCore = await fhevm.cleartextDb.readUint16({
      euint16: handles.coreMask as Hex,
    });
    const clearTraps = await fhevm.cleartextDb.readUint16({
      euint16: handles.trapMask as Hex,
    });
    expect(isOneHotNum(clearCore), "Genesis core must be 1-hot").to.equal(true);
    expect(clearCore & INNER_MASK, "Genesis core must be inside INNER_MASK").to.equal(clearCore);
    expect(clearTraps & clearCore, "Traps must never overlap core").to.equal(0);

    // Even the deployer who spawned the Genesis vault MUST NOT be allowed to decrypt the board
    await expect(
      fhevm.helpers.decryptUint16({
        euint16: handles.coreMask as Hex,
        contractAddress: deadfallAddress,
        userAddress: deployer.address,
      }),
    ).to.be.rejected;

    const balAfter = await decryptBalance(chip, chipAddress, deployer.address);
    expect(balAfter).to.equal(FAUCET_AMOUNT - SEED_POT);
  });

  // ---------------------------------------------------------------------------
  // 2. Architect Vault + Full Winning Raid
  // ---------------------------------------------------------------------------
  it("2. Architect Vault + Full Winning Raid: pays confidential jackpot and stops at Core", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    // Core at tile 5; traps at tiles 1, 6, 9, 10, 14
    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(1),
      bit(6),
      bit(9),
      bit(10),
      bit(14),
    ]);

    const createTx = await deadfall
      .connect(architect)
      .createArchitectVault(
        board.encCore,
        board.encTraps,
        board.inputProof,
        ENTRY_FEE,
        SEED_POT,
        DURATION,
      );
    const createReceipt = await createTx.wait();
    const createHcu = await fhevm.computeTransactionHCU(createReceipt!.hash);
    console.log(
      `    [HCU] createArchitectVault: global=${createHcu.globalHCU.toLocaleString()} / 20,000,000 | depth=${createHcu.maxHCUDepth.toLocaleString()} / 5,000,000 | gas=${createReceipt!.gasUsed.toLocaleString()}`,
    );
    expect(createHcu.globalHCU).to.be.lessThan(20_000_000);
    expect(createHcu.maxHCUDepth).to.be.lessThan(5_000_000);

    // Winning path: 0 (perimeter) -> 4 (safe) -> 5 (CORE!) -> 6 (trap, must not trigger post-win)
    const raidInput = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      false,
    );

    const raidTx = await deadfall
      .connect(raiderA)
      .raidVault(0, raidInput.encSteps, raidInput.encUseShield, raidInput.inputProof);
    const raidReceipt = await raidTx.wait();
    const raidHcu = await fhevm.computeTransactionHCU(raidReceipt!.hash);
    console.log(
      `    [HCU] raidVault: global=${raidHcu.globalHCU.toLocaleString()} / 20,000,000 | depth=${raidHcu.maxHCUDepth.toLocaleString()} / 5,000,000 | gas=${raidReceipt!.gasUsed.toLocaleString()}`,
    );
    expect(raidHcu.globalHCU).to.be.lessThan(20_000_000);
    expect(raidHcu.maxHCUDepth).to.be.lessThan(5_000_000);

    const rec = await deadfall.getRaidRecord(0, 0);
    const won = await fhevm.helpers.decryptBool({
      ebool: rec.won as Hex,
      contractAddress: deadfallAddress,
      userAddress: raiderA.address,
    });
    const publicWon = await fhevm.helpers.decryptPublicBool({ ebool: rec.won as Hex });
    const pathValid = await fhevm.helpers.decryptBool({
      ebool: rec.pathValid as Hex,
      contractAddress: deadfallAddress,
      userAddress: raiderA.address,
    });
    const survived = await fhevm.helpers.decryptUint8({
      euint8: rec.survivedSteps as Hex,
      contractAddress: deadfallAddress,
      userAddress: raiderA.address,
    });
    const intelSafe = await fhevm.helpers.decryptUint16({
      euint16: rec.intelSafe as Hex,
      contractAddress: deadfallAddress,
      userAddress: raiderA.address,
    });
    const intelTraps = await fhevm.helpers.decryptUint16({
      euint16: rec.intelTraps as Hex,
      contractAddress: deadfallAddress,
      userAddress: raiderA.address,
    });

    expect(won).to.equal(true);
    expect(publicWon).to.equal(true);
    expect(pathValid).to.equal(true);
    expect(survived).to.equal(3);
    expect(intelSafe).to.equal(maskOf([0, 4, 5]));
    expect(intelTraps).to.equal(0); // Step 3 (tile 6 trap) never executed after winning on step 2

    // Raider A paid ENTRY_FEE and won SEED_POT + ENTRY_FEE => net +SEED_POT
    const raiderBal = await decryptBalance(chip, chipAddress, raiderA.address);
    expect(raiderBal).to.equal(FAUCET_AMOUNT + SEED_POT);

    // Tile 6 trap must still be armed in vault.trapMask
    const handles = await deadfall.getVaultHandles(0);
    const remainingTraps = await fhevm.cleartextDb.readUint16({
      euint16: handles.trapMask as Hex,
    });
    expect(remainingTraps).to.equal(maskOf([1, 6, 9, 10, 14]));
  });

  // ---------------------------------------------------------------------------
  // 3. Shield Absorption + Persistent Mutating Encrypted State
  // ---------------------------------------------------------------------------
  it("3. Shield Absorption + Mutating Traps: Raider A disarms traps 1 & 2, Raider B walks safely over them", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, raiderB, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderB, farFuture);

    // Core at 10; traps at 0 (#1), 1 (#2), 2 (#3), 6 (#4), 9 (#5)
    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(10), [
      bit(0),
      bit(1),
      bit(2),
      bit(6),
      bit(9),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    // Raider A raids 0 -> 1 -> 5 -> 9 WITH Aegis Shield
    // Step 0 (tile 0): Trap #1 absorbed by shield & disarmed!
    // Step 1 (tile 1): Trap #2 fatal hit & disarmed!
    // Steps 2 & 3 (5, 9): Unreached -> Trap #5 at tile 9 remains armed and hidden
    const raidAInput = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(1), bit(5), bit(9)],
      true,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, raidAInput.encSteps, raidAInput.encUseShield, raidAInput.inputProof)
    ).wait();

    const recA = await deadfall.getRaidRecord(0, 0);
    expect(
      await fhevm.helpers.decryptBool({
        ebool: recA.won as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(false);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: recA.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(1);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: recA.intelTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(maskOf([0, 1]));
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: recA.intelSafe as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(0);

    // Raider A paid ENTRY_FEE + SHIELD_FEE
    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(
      FAUCET_AMOUNT - ENTRY_FEE - SHIELD_FEE,
    );

    // Raider B walks over tile 0 and tile 1 WITHOUT a shield -> survives both, reaches 5 safely, dies on tile 6 (trap #4)
    const raidBInput = await encryptRaidInput(
      deadfallAddress,
      raiderB.address,
      [bit(0), bit(1), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderB)
        .raidVault(0, raidBInput.encSteps, raidBInput.encUseShield, raidBInput.inputProof)
    ).wait();

    const recB = await deadfall.getRaidRecord(0, 1);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: recB.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(3);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: recB.intelSafe as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(maskOf([0, 1, 5]));
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: recB.intelTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(maskOf([6]));

    // Remaining armed traps in encrypted board state: only 2 (#3) and 9 (#5)
    const handles = await deadfall.getVaultHandles(0);
    const remaining = await fhevm.cleartextDb.readUint16({ euint16: handles.trapMask as Hex });
    expect(remaining).to.equal(maskOf([2, 9]));
  });

  // ---------------------------------------------------------------------------
  // 4. ACL Isolation Security Test
  // ---------------------------------------------------------------------------
  it("4. ACL Isolation: Raider B cannot decrypt Raider A's personal raid intel or vault handles", async function () {
    const { chip, deadfall, deadfallAddress, architect, raiderA, raiderB, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(10), [
      bit(0),
      bit(1),
      bit(2),
      bit(6),
      bit(9),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    const raidAInput = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, raidAInput.encSteps, raidAInput.encUseShield, raidAInput.inputProof)
    ).wait();

    const recA = await deadfall.getRaidRecord(0, 0);
    const handles = await deadfall.getVaultHandles(0);

    // Raider B cannot decrypt any of Raider A's private intel handles
    await expect(
      fhevm.helpers.decryptUint16({
        euint16: recA.intelTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.be.rejected;

    await expect(
      fhevm.helpers.decryptUint16({
        euint16: recA.intelSafe as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.be.rejected;

    await expect(
      fhevm.helpers.decryptUint8({
        euint8: recA.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.be.rejected;

    // Neither Raider A nor Architect can user-decrypt active vault trapMask / coreMask
    await expect(
      fhevm.helpers.decryptUint16({
        euint16: handles.trapMask as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.be.rejected;

    await expect(
      fhevm.helpers.decryptUint16({
        euint16: handles.coreMask as Hex,
        contractAddress: deadfallAddress,
        userAddress: architect.address,
      }),
    ).to.be.rejected;
  });

  // ---------------------------------------------------------------------------
  // 5. Anti-Cheat Validation Test
  // ---------------------------------------------------------------------------
  it("5. Anti-Cheat Path Validation: teleport, non-perimeter entry, and multi-bit masks fail branchlessly", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(0),
      bit(1),
      bit(2),
      bit(6),
      bit(9),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    const cheatPaths: Array<{ name: string; steps: [bigint, bigint, bigint, bigint] }> = [
      {
        name: "Teleport diagonal 0 -> 5 -> 6 -> 10",
        steps: [bit(0), bit(5), bit(6), bit(10)],
      },
      {
        name: "Non-perimeter spawn directly on core 5 -> 6 -> 10 -> 9",
        steps: [bit(5), bit(6), bit(10), bit(9)],
      },
      {
        name: "Multi-bit sweep mask on step 0",
        steps: [bit(0) | bit(5), bit(4), bit(8), bit(12)],
      },
    ];

    for (let i = 0; i < cheatPaths.length; i++) {
      const cheat = cheatPaths[i]!;
      const enc = await encryptRaidInput(deadfallAddress, raiderA.address, cheat.steps, false);
      await (
        await deadfall
          .connect(raiderA)
          .raidVault(0, enc.encSteps, enc.encUseShield, enc.inputProof)
      ).wait();

      const rec = await deadfall.getRaidRecord(0, i);
      expect(
        await fhevm.helpers.decryptBool({
          ebool: rec.pathValid as Hex,
          contractAddress: deadfallAddress,
          userAddress: raiderA.address,
        }),
        `${cheat.name}: pathValid must be false`,
      ).to.equal(false);
      expect(
        await fhevm.helpers.decryptBool({
          ebool: rec.won as Hex,
          contractAddress: deadfallAddress,
          userAddress: raiderA.address,
        }),
        `${cheat.name}: won must be false`,
      ).to.equal(false);
      expect(
        await fhevm.helpers.decryptUint8({
          euint8: rec.survivedSteps as Hex,
          contractAddress: deadfallAddress,
          userAddress: raiderA.address,
        }),
        `${cheat.name}: survivedSteps must be 0`,
      ).to.equal(0);
      expect(
        await fhevm.helpers.decryptUint16({
          euint16: rec.intelTraps as Hex,
          contractAddress: deadfallAddress,
          userAddress: raiderA.address,
        }),
        `${cheat.name}: intelTraps must be 0`,
      ).to.equal(0);
      expect(
        await fhevm.helpers.decryptUint16({
          euint16: rec.intelSafe as Hex,
          contractAddress: deadfallAddress,
          userAddress: raiderA.address,
        }),
        `${cheat.name}: intelSafe must be 0`,
      ).to.equal(0);
    }

    // Traps untouched and zero jackpot paid (raider only lost 3 entry fees)
    const handles = await deadfall.getVaultHandles(0);
    expect(
      await fhevm.cleartextDb.readUint16({ euint16: handles.trapMask as Hex }),
    ).to.equal(maskOf([0, 1, 2, 6, 9]));
    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(
      FAUCET_AMOUNT - 3n * ENTRY_FEE,
    );
  });

  // ---------------------------------------------------------------------------
  // 6. Silent-Zero ERC-7984 Protection Test
  // ---------------------------------------------------------------------------
  it("6. Silent-Zero ERC-7984 Protection: unpaid raider cannot win, mutate traps, or extract intel", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, brokeRaider, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    // brokeRaider sets operator WITHOUT minting any dCHIP (0 balance)
    await (await chip.connect(brokeRaider).setOperator(deadfallAddress, farFuture)).wait();

    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(0),
      bit(1),
      bit(2),
      bit(6),
      bit(9),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    // Broke raider submits exact winning path: 4 -> 5 -> 6 -> 10 (4 is safe perimeter, 5 is Core!)
    const encWin = await encryptRaidInput(
      deadfallAddress,
      brokeRaider.address,
      [bit(4), bit(5), bit(6), bit(10)],
      false,
    );
    await (
      await deadfall
        .connect(brokeRaider)
        .raidVault(0, encWin.encSteps, encWin.encUseShield, encWin.inputProof)
    ).wait();

    const rec = await deadfall.getRaidRecord(0, 0);
    expect(
      await fhevm.helpers.decryptBool({
        ebool: rec.pathValid as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(true);
    expect(
      await fhevm.helpers.decryptBool({
        ebool: rec.won as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(false);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: rec.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(0);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: rec.intelSafe as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(0);

    // Balance remains 0, vault stays uncracked, and traps remain untouched
    expect(await decryptBalance(chip, chipAddress, brokeRaider.address)).to.equal(0n);
    const handles = await deadfall.getVaultHandles(0);
    expect(await fhevm.cleartextDb.readBool({ ebool: handles.isCracked as Hex })).to.equal(false);
    expect(
      await fhevm.cleartextDb.readUint16({ euint16: handles.trapMask as Hex }),
    ).to.equal(maskOf([0, 1, 2, 6, 9]));
  });

  // ---------------------------------------------------------------------------
  // 7. Double-Crack Race Protection (Atomic Late-Raider Refund)
  // ---------------------------------------------------------------------------
  it("7. Double-Crack Race Protection: second raid on already-cracked vault gets won == false and atomic fee refund", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, raiderB, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderB, farFuture);

    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(1),
      bit(2),
      bit(6),
      bit(9),
      bit(14),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    // Raider A cracks the vault first
    const raidA = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, raidA.encSteps, raidA.encUseShield, raidA.inputProof)
    ).wait();

    // Before finalizeCrack is called, Raider B submits the same winning path (with Shield!)
    const raidB = await encryptRaidInput(
      deadfallAddress,
      raiderB.address,
      [bit(0), bit(4), bit(5), bit(6)],
      true,
    );
    await (
      await deadfall
        .connect(raiderB)
        .raidVault(0, raidB.encSteps, raidB.encUseShield, raidB.inputProof)
    ).wait();

    const recA = await deadfall.getRaidRecord(0, 0);
    const recB = await deadfall.getRaidRecord(0, 1);

    expect(await fhevm.helpers.decryptPublicBool({ ebool: recA.won as Hex })).to.equal(true);
    expect(await fhevm.helpers.decryptPublicBool({ ebool: recB.won as Hex })).to.equal(false);

    // Raider A got full jackpot; Raider B got 100% atomic refund of ENTRY_FEE + SHIELD_FEE!
    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(
      FAUCET_AMOUNT + SEED_POT,
    );
    expect(await decryptBalance(chip, chipAddress, raiderB.address)).to.equal(FAUCET_AMOUNT);

    const handles = await deadfall.getVaultHandles(0);
    expect(await fhevm.helpers.decryptPublicBool({ ebool: handles.seedFunded as Hex })).to.equal(true);
    expect(await fhevm.cleartextDb.readUint64({ euint64: handles.potBalance as Hex })).to.equal(0n);
  });

  // ---------------------------------------------------------------------------
  // 8. Provable Fairness Audit (checkSignatures + Tamper Rejection + Expiry)
  // ---------------------------------------------------------------------------
  it("8. Provable Fairness Audit: finalizeCrack, verifyVaultAudit, tamper revert, and expiry refund", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, raiderB, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderB, farFuture);

    // --- Part A: Cracked vault with 1 disarmed trap -> finalizeCrack -> verifyVaultAudit ---
    const initialTraps = [0, 6, 9, 10, 14];
    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(0),
      bit(6),
      bit(9),
      bit(10),
      bit(14),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    // Raid 0 (losing): Raider A steps on tile 0 trap (disarms tile 0!) and dies
    const loseInput = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, loseInput.encSteps, loseInput.encUseShield, loseInput.inputProof)
    ).wait();

    // Raid 1 (winning): Raider B enters via tile 4 -> hits Core at tile 5!
    const winInput = await encryptRaidInput(
      deadfallAddress,
      raiderB.address,
      [bit(4), bit(5), bit(6), bit(10)],
      false,
    );
    await (
      await deadfall
        .connect(raiderB)
        .raidVault(0, winInput.encSteps, winInput.encUseShield, winInput.inputProof)
    ).wait();

    // Tamper check 1: losing raid cannot finalize crack (even with valid KMS proof for false, or forged true)
    const losingRec = await deadfall.getRaidRecord(0, 0);
    const losingProof = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: losingRec.won as Hex,
    });
    expect(losingProof.clearValue).to.equal(false);
    await expect(
      deadfall.finalizeCrack(0, 0, false, losingProof.checkSignaturesArgs.decryptionProof),
    ).to.be.revertedWithCustomError(deadfall, "RaidDidNotWin");
    await expect(
      deadfall.finalizeCrack(0, 0, true, losingProof.checkSignaturesArgs.decryptionProof),
    ).to.be.revert(ethers);

    // Valid finalizeCrack on Raid 1
    const winningRec = await deadfall.getRaidRecord(0, 1);
    const winProof = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: winningRec.won as Hex,
    });
    expect(winProof.clearValue).to.equal(true);
    await (
      await deadfall.finalizeCrack(0, 1, true, winProof.checkSignaturesArgs.decryptionProof)
    ).wait();

    const pendingSummary = await deadfall.getVaultSummary(0);
    expect(pendingSummary.status).to.equal(1n); // CRACKED_PENDING_AUDIT
    expect(pendingSummary.publicWinner).to.equal(raiderB.address);
    expect(pendingSummary.winningRaidId).to.equal(1n);

    // Publicly decrypt [initialTrapMask, trapMask, coreMask] in exact order with KMS signatures
    const handles = await deadfall.getVaultHandles(0);
    const auditDecrypt = await fhevm.client.decryptPublicValuesWithSignatures({
      encryptedValues: [
        handles.initialTrapMask as Hex,
        handles.trapMask as Hex,
        handles.coreMask as Hex,
      ],
    });

    const clearInitial = Number(auditDecrypt.clearValues[0]!.value);
    const clearRemaining = Number(auditDecrypt.clearValues[1]!.value);
    const clearCore = Number(auditDecrypt.clearValues[2]!.value);
    const auditProof = auditDecrypt.checkSignaturesArgs.decryptionProof;

    expect(clearInitial).to.equal(maskOf(initialTraps));
    expect(clearRemaining).to.equal(maskOf([6, 9, 10, 14])); // Tile 0 trap was disarmed!
    expect(clearCore).to.equal(maskOf([5]));

    // Tamper check 2: submitting altered clearCore MUST revert FHE.checkSignatures
    await expect(
      deadfall.verifyVaultAudit(0, clearInitial, clearRemaining, maskOf([6]), auditProof),
    ).to.be.revert(ethers);

    // Valid verifyVaultAudit permanently records the proven truth map
    await (
      await deadfall.verifyVaultAudit(0, clearInitial, clearRemaining, clearCore, auditProof)
    ).wait();

    const auditedSummary = await deadfall.getVaultSummary(0);
    expect(auditedSummary.status).to.equal(3n); // AUDITED
    expect(auditedSummary.revealedInitialTraps).to.equal(BigInt(maskOf(initialTraps)));
    expect(auditedSummary.revealedRemainingTraps).to.equal(BigInt(maskOf([6, 9, 10, 14])));
    expect(auditedSummary.revealedCore).to.equal(BigInt(maskOf([5])));

    // --- Part B: Uncracked expired vault -> triggerExpiryAudit returns pot + enables audit ---
    await (
      await deadfall.connect(architect).createGenesisVault(ENTRY_FEE, SEED_POT, 120n)
    ).wait();

    // Raider A fails or pays entry fee on vault 1 (even if they lose, fee increases pot unless they win)
    const archBalBeforeExpiry = await decryptBalance(chip, chipAddress, architect.address);

    await networkHelpers.time.increase(121);
    await (await deadfall.triggerExpiryAudit(1)).wait();

    const archBalAfterExpiry = await decryptBalance(chip, chipAddress, architect.address);
    expect(archBalAfterExpiry).to.equal(archBalBeforeExpiry + SEED_POT);

    const handlesV1 = await deadfall.getVaultHandles(1);
    expect(handlesV1.initialTrapMask).to.equal(handlesV1.trapMask); // 0 raids => identical handles
    // Deduplicated 2-handle KMS proof for 0-raid expired vaults
    const expiryAudit = await fhevm.client.decryptPublicValuesWithSignatures({
      encryptedValues: [handlesV1.initialTrapMask as Hex, handlesV1.coreMask as Hex],
    });
    const clearV1Traps = Number(expiryAudit.clearValues[0]!.value);
    const clearV1Core = Number(expiryAudit.clearValues[1]!.value);
    // Mismatched initial vs remaining on identical handles must revert
    await expect(
      deadfall.verifyVaultAudit(
        1,
        clearV1Traps,
        clearV1Traps ^ 1,
        clearV1Core,
        expiryAudit.checkSignaturesArgs.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(deadfall, "InvalidVaultParams");

    await (
      await deadfall.verifyVaultAudit(
        1,
        clearV1Traps,
        clearV1Traps,
        clearV1Core,
        expiryAudit.checkSignaturesArgs.decryptionProof,
      )
    ).wait();

    const v1Summary = await deadfall.getVaultSummary(1);
    expect(v1Summary.status).to.equal(3n); // AUDITED
    expect(isOneHotNum(Number(v1Summary.revealedCore))).to.equal(true);
    expect(Number(v1Summary.revealedCore) & INNER_MASK).to.equal(Number(v1Summary.revealedCore));
    expect(Number(v1Summary.revealedInitialTraps) & Number(v1Summary.revealedCore)).to.equal(0);
  });

  // ---------------------------------------------------------------------------
  // 9. Encrypted Proximity Sonar (Edge Non-Wrap, Post-Mutation Drop, ACL, Zero-Leak)
  // ---------------------------------------------------------------------------
  it("9. Encrypted Proximity Sonar: exact orthogonal trap counts, no row-wrap, live post-disarm drop, ACL & unpaid guard", async function () {
    const { chip, deadfall, deadfallAddress, architect, raiderA, raiderB, brokeRaider, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderB, farFuture);
    await (await chip.connect(brokeRaider).setOperator(deadfallAddress, farFuture)).wait();

    // Core at tile 10 (C3); Traps at [1, 4, 6, 9, 13] -> tile 5 (B2) starts surrounded by 4 traps!
    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(10), [
      bit(1),
      bit(4),
      bit(6),
      bit(9),
      bit(13),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          DURATION,
        )
    ).wait();

    // A) Edge non-wrap test: Raider A ends on tile 3 (D1). Trap at tile 4 (A2) must NOT wrap as neighbor!
    const wrapRaid = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(15), bit(11), bit(7), bit(3)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, wrapRaid.encSteps, wrapRaid.encUseShield, wrapRaid.inputProof)
    ).wait();

    const wrapRec = await deadfall.getRaidRecord(0, 0);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: wrapRec.sonarTile as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(bit(3));
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: wrapRec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(0n);

    // B) Shielded breach disarms traps 1 (B1) and 6 (C2), leaving {4, 9, 13} armed.
    const disarmRaid = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(1), bit(5), bit(6)],
      true,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, disarmRaid.encSteps, disarmRaid.encUseShield, disarmRaid.inputProof)
    ).wait();

    const disarmRec = await deadfall.getRaidRecord(0, 1);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: disarmRec.sonarTile as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(bit(6));
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: disarmRec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(0n);

    // C) Raider B probes ending on tile 5 (B2): 2 remaining neighbor traps {4, 9}
    const probe1 = await encryptRaidInput(
      deadfallAddress,
      raiderB.address,
      [bit(3), bit(2), bit(1), bit(5)],
      false,
    );
    await (
      await deadfall
        .connect(raiderB)
        .raidVault(0, probe1.encSteps, probe1.encUseShield, probe1.inputProof)
    ).wait();

    const probe1Rec = await deadfall.getRaidRecord(0, 2);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: probe1Rec.sonarTile as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(bit(5));
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: probe1Rec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(2n);

    // ACL isolation: Raider A cannot decrypt Raider B's sonarTile or sonarTraps
    let aclBlocked = false;
    try {
      await fhevm.helpers.decryptUint8({
        euint8: probe1Rec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      });
    } catch {
      aclBlocked = true;
    }
    expect(aclBlocked).to.equal(true);

    // D) Raider A silently disarms tile 4 (A2); Raider B repeats probe -> sonar drops from 2 to 1!
    const disarm4 = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, disarm4.encSteps, disarm4.encUseShield, disarm4.inputProof)
    ).wait();

    const probe2 = await encryptRaidInput(
      deadfallAddress,
      raiderB.address,
      [bit(3), bit(2), bit(1), bit(5)],
      false,
    );
    await (
      await deadfall
        .connect(raiderB)
        .raidVault(0, probe2.encSteps, probe2.encUseShield, probe2.inputProof)
    ).wait();

    const probe2Rec = await deadfall.getRaidRecord(0, 4);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: probe2Rec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderB.address,
      }),
    ).to.equal(1n);

    // E) Unpaid raider gets 0 sonarTile and 0 sonarTraps (zero leakage)
    const unpaid = await encryptRaidInput(
      deadfallAddress,
      brokeRaider.address,
      [bit(3), bit(2), bit(1), bit(5)],
      false,
    );
    await (
      await deadfall
        .connect(brokeRaider)
        .raidVault(0, unpaid.encSteps, unpaid.encUseShield, unpaid.inputProof)
    ).wait();

    const unpaidRec = await deadfall.getRaidRecord(0, 5);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: unpaidRec.sonarTile as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(0n);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: unpaidRec.sonarTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.equal(0n);
  });

  // ---------------------------------------------------------------------------
  // 10. Unfunded-Seed Honeypot Protection & Strict potBalance ACL
  // ---------------------------------------------------------------------------
  it("10. Unfunded-Seed Honeypot Guard & Pot ACL: broke creator seedFunded == false, victim refunded 100%, creator cannot decrypt potBalance", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, brokeRaider, raiderA, farFuture } =
      await deployFixture();

    // Broke creator approves operator with 0 dCHIP balance and spawns a decoy 500 dCHIP Genesis vault
    await (await chip.connect(brokeRaider).setOperator(deadfallAddress, farFuture)).wait();
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    await (
      await deadfall.connect(brokeRaider).createGenesisVault(ENTRY_FEE, 500n * DCHIP, 120n)
    ).wait();

    const handles = await deadfall.getVaultHandles(0);

    // Public solvency flag immediately exposes the unfunded vault
    expect(await fhevm.helpers.decryptPublicBool({ ebool: handles.seedFunded as Hex })).to.equal(
      false,
    );

    // Strict allowThis-only potBalance: even the creator cannot decrypt potBalance before Raid #0
    await expect(
      fhevm.helpers.decryptUint64({
        euint64: handles.potBalance as Hex,
        contractAddress: deadfallAddress,
        userAddress: brokeRaider.address,
      }),
    ).to.be.rejected;

    // Victim raider raids anyway -> branchless no-op + 100% atomic refund of ENTRY_FEE + SHIELD_FEE
    const victimRaid = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(5), bit(6)],
      true,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, victimRaid.encSteps, victimRaid.encUseShield, victimRaid.inputProof)
    ).wait();

    const rec = await deadfall.getRaidRecord(0, 0);
    expect(await fhevm.helpers.decryptPublicBool({ ebool: rec.won as Hex })).to.equal(false);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: rec.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(0);
    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(FAUCET_AMOUNT);

    // Expiry sweep gives the broke attacker 0 dCHIP (zero honeypot EV)
    await networkHelpers.time.increase(121);
    await (await deadfall.triggerExpiryAudit(0)).wait();
    expect(await decryptBalance(chip, chipAddress, brokeRaider.address)).to.equal(0n);
  });

  // ---------------------------------------------------------------------------
  // 11. Expiry vs FinalizeCrack Race & Architect Self-Raid Prevention
  // ---------------------------------------------------------------------------
  it("11. Race & Self-Raid Guards: Architect cannot self-raid; expiry cannot erase unfinalized winner credit", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    const board = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(0),
      bit(1),
      bit(6),
      bit(9),
      bit(14),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board.encCore,
          board.encTraps,
          board.inputProof,
          ENTRY_FEE,
          SEED_POT,
          120n,
        )
    ).wait();

    // Architect cannot self-raid their own Architect vault
    const selfRaid = await encryptRaidInput(
      deadfallAddress,
      architect.address,
      [bit(4), bit(5), bit(6), bit(10)],
      false,
    );
    await expect(
      deadfall
        .connect(architect)
        .raidVault(0, selfRaid.encSteps, selfRaid.encUseShield, selfRaid.inputProof),
    ).to.be.revertedWithCustomError(deadfall, "CreatorCannotRaidArchitectVault");

    // Raider A cracks the vault, but nobody calls finalizeCrack before expiry
    const winRaid = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(4), bit(5), bit(6), bit(10)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(0, winRaid.encSteps, winRaid.encUseShield, winRaid.inputProof)
    ).wait();

    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(
      FAUCET_AMOUNT + SEED_POT,
    );

    const archBalBeforeExpiry = await decryptBalance(chip, chipAddress, architect.address);
    await networkHelpers.time.increase(121);
    await (await deadfall.triggerExpiryAudit(0)).wait();

    // Pot was already drained by Raider A -> creator sweeps 0
    expect(await decryptBalance(chip, chipAddress, architect.address)).to.equal(
      archBalBeforeExpiry,
    );

    // Post-expiry finalizeCrack STILL credits publicWinner & winningRaidId
    const winRec = await deadfall.getRaidRecord(0, 0);
    const winProof = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: winRec.won as Hex,
    });
    await (
      await deadfall.finalizeCrack(0, 0, true, winProof.checkSignaturesArgs.decryptionProof)
    ).wait();

    const afterFinalize = await deadfall.getVaultSummary(0);
    expect(afterFinalize.publicWinner).to.equal(raiderA.address);
    expect(afterFinalize.winningRaidId).to.equal(0n);

    // Second finalizeCrack call must revert VaultAlreadyFinalized
    await expect(
      deadfall.finalizeCrack(0, 0, true, winProof.checkSignaturesArgs.decryptionProof),
    ).to.be.revertedWithCustomError(deadfall, "VaultAlreadyFinalized");

    // Audit still completes cleanly (0-disarm handles deduplicated if unchanged)
    const h = await deadfall.getVaultHandles(0);
    const auditHandles =
      h.initialTrapMask === h.trapMask
        ? [h.initialTrapMask as Hex, h.coreMask as Hex]
        : [h.initialTrapMask as Hex, h.trapMask as Hex, h.coreMask as Hex];
    const auditDecrypt = await fhevm.client.decryptPublicValuesWithSignatures({
      encryptedValues: auditHandles,
    });
    const clearInitial = Number(auditDecrypt.clearValues[0]!.value);
    const clearRemaining =
      h.initialTrapMask === h.trapMask ? clearInitial : Number(auditDecrypt.clearValues[1]!.value);
    const clearCore = Number(auditDecrypt.clearValues[auditDecrypt.clearValues.length - 1]!.value);

    await (
      await deadfall.verifyVaultAudit(
        0,
        clearInitial,
        clearRemaining,
        clearCore,
        auditDecrypt.checkSignaturesArgs.decryptionProof,
      )
    ).wait();

    const finalSummary = await deadfall.getVaultSummary(0);
    expect(finalSummary.status).to.equal(3n); // AUDITED
    expect(finalSummary.publicWinner).to.equal(raiderA.address);
  });

  // ---------------------------------------------------------------------------
  // 12. Malformed Architect Inputs, Shield+Core Win, Revisit, Row-Wrap & Reverts
  // ---------------------------------------------------------------------------
  it("12. Edge Cases & Reverts: malformed architect fallback, row-wrap rejection, shield+core win, backtrack revisit, and custom errors", async function () {
    const { chip, chipAddress, deadfall, deadfallAddress, architect, raiderA, farFuture } =
      await deployFixture();

    await fundAndApprove(chip, deadfallAddress, architect, farFuture);
    await fundAndApprove(chip, deadfallAddress, raiderA, farFuture);

    // Custom error checks on constructor & vault params
    await expect(
      ethers.deployContract("Deadfall", ["0x0000000000000000000000000000000000000000"]),
    ).to.be.revertedWithCustomError(deadfall, "InvalidChipAddress");
    await expect(
      deadfall.connect(architect).createGenesisVault(1n, SEED_POT, DURATION),
    ).to.be.revertedWithCustomError(deadfall, "InvalidVaultParams");
    await expect(
      deadfall.connect(architect).createGenesisVault(ENTRY_FEE, 0n, DURATION),
    ).to.be.revertedWithCustomError(deadfall, "InvalidVaultParams");
    await expect(
      deadfall.connect(architect).createGenesisVault(ENTRY_FEE, SEED_POT, 59n),
    ).to.be.revertedWithCustomError(deadfall, "InvalidVaultParams");

    // A) Malformed Architect core (perimeter bit 0) + multi-bit trap (bit 1 | bit 2) + core-overlap trap
    const badBoard = await encryptArchitectBoard(deadfallAddress, architect.address, bit(0), [
      bit(1) | bit(2), // non-1-hot -> masked to 0
      bit(3),          // valid 1-hot
      bit(5),          // valid unless fallback core lands on 5 (in which case masked out!)
      bit(6),
      bit(10),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          badBoard.encCore,
          badBoard.encTraps,
          badBoard.inputProof,
          ENTRY_FEE,
          SEED_POT,
          120n,
        )
    ).wait();

    const badHandles = await deadfall.getVaultHandles(0);
    const sanitizedCore = await fhevm.cleartextDb.readUint16({
      euint16: badHandles.coreMask as Hex,
    });
    const sanitizedTraps = await fhevm.cleartextDb.readUint16({
      euint16: badHandles.trapMask as Hex,
    });
    expect(isOneHotNum(sanitizedCore)).to.equal(true);
    expect(sanitizedCore & INNER_MASK).to.equal(sanitizedCore);
    expect(sanitizedTraps & sanitizedCore).to.equal(0);
    expect(sanitizedTraps & maskOf([1, 2])).to.equal(0); // non-1-hot trap rejected
    expect(sanitizedTraps & maskOf([3])).to.equal(maskOf([3])); // valid 1-hot trap preserved

    // VaultNotExpired & VaultNotPendingAudit guards
    await expect(deadfall.triggerExpiryAudit(0)).to.be.revertedWithCustomError(
      deadfall,
      "VaultNotExpired",
    );
    await expect(deadfall.verifyVaultAudit(0, 0, 0, 0, "0x")).to.be.revertedWithCustomError(
      deadfall,
      "VaultNotPendingAudit",
    );

    // B) Vault #1: Core at 5, trap at 0 (perimeter) -> test row-wrap rejection, backtrack revisit, and Shield+Core win
    const board1 = await encryptArchitectBoard(deadfallAddress, architect.address, bit(5), [
      bit(0),
      bit(1),
      bit(6),
      bit(9),
      bit(14),
    ]);
    await (
      await deadfall
        .connect(architect)
        .createArchitectVault(
          board1.encCore,
          board1.encTraps,
          board1.inputProof,
          ENTRY_FEE,
          SEED_POT,
          120n,
        )
    ).wait();

    // Row-wrap cheat: 3 (D1) -> 4 (A2) -> 5 -> 6 must fail pathValid!
    const wrapCheat = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(3), bit(4), bit(5), bit(6)],
      false,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(1, wrapCheat.encSteps, wrapCheat.encUseShield, wrapCheat.inputProof)
    ).wait();
    const wrapRec = await deadfall.getRaidRecord(1, 0);
    expect(
      await fhevm.helpers.decryptBool({
        ebool: wrapRec.pathValid as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(false);

    // Shielded raid with backtrack over disarmed trap: 0 (trap absorbed & disarmed) -> 4 (safe) -> 0 (already disarmed, safe!) -> 4 (safe)
    const backtrackRaid = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(0), bit(4), bit(0), bit(4)],
      true,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(1, backtrackRaid.encSteps, backtrackRaid.encUseShield, backtrackRaid.inputProof)
    ).wait();
    const btRec = await deadfall.getRaidRecord(1, 1);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: btRec.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(4);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: btRec.intelTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(maskOf([0]));

    // Shielded trap-absorb + Core win in 1 raid: 1 (trap absorbed) -> 5 (CORE!) -> 6 -> 10
    const balBeforeWin = await decryptBalance(chip, chipAddress, raiderA.address);
    const shieldWin = await encryptRaidInput(
      deadfallAddress,
      raiderA.address,
      [bit(1), bit(5), bit(6), bit(10)],
      true,
    );
    await (
      await deadfall
        .connect(raiderA)
        .raidVault(1, shieldWin.encSteps, shieldWin.encUseShield, shieldWin.inputProof)
    ).wait();
    const swRec = await deadfall.getRaidRecord(1, 2);
    expect(await fhevm.helpers.decryptPublicBool({ ebool: swRec.won as Hex })).to.equal(true);
    expect(
      await fhevm.helpers.decryptUint8({
        euint8: swRec.survivedSteps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(2);
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: swRec.intelTraps as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(maskOf([1]));
    expect(
      await fhevm.helpers.decryptUint16({
        euint16: swRec.intelSafe as Hex,
        contractAddress: deadfallAddress,
        userAddress: raiderA.address,
      }),
    ).to.equal(maskOf([5]));
    // Won SEED_POT + prior two raids' fees (ENTRY_FEE + ENTRY_FEE + SHIELD_FEE)
    expect(await decryptBalance(chip, chipAddress, raiderA.address)).to.equal(
      balBeforeWin + SEED_POT + 2n * ENTRY_FEE + SHIELD_FEE,
    );

    // VaultExpired guard after deadline
    await networkHelpers.time.increase(121);
    await expect(
      deadfall
        .connect(raiderA)
        .raidVault(0, wrapCheat.encSteps, wrapCheat.encUseShield, wrapCheat.inputProof),
    ).to.be.revertedWithCustomError(deadfall, "VaultExpired");
  });
});
