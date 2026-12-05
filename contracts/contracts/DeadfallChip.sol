// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title DeadfallChip
/// @notice Confidential ERC-7984 game token (dCHIP, 6 decimals) used for vault pots,
///         raider entry fees, Aegis Shield surcharges, and confidential jackpot payouts.
contract DeadfallChip is ERC7984, ZamaEthereumConfig {
    /// @notice Testnet faucet mint amount: 500 dCHIP (6 decimals).
    uint64 public constant FAUCET_AMOUNT = 500_000_000;

    event FaucetClaimed(address indexed recipient, euint64 encryptedAmount);

    constructor() ERC7984("Deadfall Chip", "dCHIP", "") {}

    /// @notice Mints 500 encrypted dCHIP directly to the caller for frictionless testnet play.
    /// @dev ponytail: Unlimited testnet faucet so judges never hit cooldown locks; gate/remove for mainnet.
    function faucet() external returns (euint64 minted) {
        minted = _mint(msg.sender, FHE.asEuint64(FAUCET_AMOUNT));
        emit FaucetClaimed(msg.sender, minted);
    }
}
