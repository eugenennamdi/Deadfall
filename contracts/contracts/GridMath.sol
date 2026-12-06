// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16} from "@fhevm/solidity/lib/FHE.sol";

/// @title GridMath
/// @notice Pure branchless 4x4 bitmask operations over `euint16` for DEADFALL.
/// @dev Tile index i in [0..15] maps to bit (1 << i), row = i / 4, col = i % 4:
///      0  1  2  3
///      4  5  6  7
///      8  9 10 11
///     12 13 14 15
library GridMath {
    /// @dev 12 outer perimeter tiles: 0,1,2,3,4,7,8,11,12,13,14,15
    uint16 internal constant PERIMETER_MASK = 0xF99F;

    /// @dev 4 inner core tiles: 5,6,9,10
    uint16 internal constant INNER_MASK = 0x0660;

    /// @dev Excludes rightmost column (bits 3,7,11,15) before shifting right (+1)
    uint16 internal constant NOT_RIGHT_EDGE = 0x7777;

    /// @dev Excludes leftmost column (bits 0,4,8,12) before shifting left (-1)
    uint16 internal constant NOT_LEFT_EDGE = 0xEEEE;

    /// @notice Returns encrypted true iff `m` has exactly one bit set.
    function isOneHot(euint16 m) internal returns (ebool) {
        ebool nonZero = FHE.ne(m, uint16(0));
        euint16 clearedLowest = FHE.and(m, FHE.sub(m, uint16(1)));
        return FHE.and(nonZero, FHE.eq(clearedLowest, uint16(0)));
    }

    /// @notice Returns encrypted true iff `m` overlaps the 12-tile perimeter.
    function isPerimeter(euint16 m) internal returns (ebool) {
        return FHE.ne(FHE.and(m, PERIMETER_MASK), uint16(0));
    }

    /// @notice Returns encrypted true iff `m` overlaps the 4-tile inner core.
    function isInner(euint16 m) internal returns (ebool) {
        return FHE.ne(FHE.and(m, INNER_MASK), uint16(0));
    }

    /// @notice Returns encrypted true iff 1-hot tile `b` is orthogonally adjacent to 1-hot tile `a`.
    function isOrthogonallyAdjacent(euint16 a, euint16 b) internal returns (ebool) {
        euint16 right = FHE.shl(FHE.and(a, NOT_RIGHT_EDGE), uint8(1));
        euint16 left = FHE.shr(FHE.and(a, NOT_LEFT_EDGE), uint8(1));
        euint16 down = FHE.shl(a, uint8(4));
        euint16 up = FHE.shr(a, uint8(4));

        // Balanced OR tree keeps sequential HCU depth at 2 instead of 3.
        euint16 neighbors = FHE.or(FHE.or(right, left), FHE.or(down, up));
        return FHE.ne(FHE.and(b, neighbors), uint16(0));
    }

    /// @notice Counts bits set in `mask` that are orthogonally adjacent (N, S, E, W) to 1-hot tile `m` (0..4).
    /// @dev Returns encrypted 0 when `m == 0`, preventing any leakage on unpaid or invalid raids.
    function countAdjacentBits(euint16 m, euint16 mask) internal returns (euint8) {
        ebool right = FHE.ne(FHE.and(FHE.shl(FHE.and(m, NOT_RIGHT_EDGE), uint8(1)), mask), uint16(0));
        ebool left = FHE.ne(FHE.and(FHE.shr(FHE.and(m, NOT_LEFT_EDGE), uint8(1)), mask), uint16(0));
        ebool down = FHE.ne(FHE.and(FHE.shl(m, uint8(4)), mask), uint16(0));
        ebool up = FHE.ne(FHE.and(FHE.shr(m, uint8(4)), mask), uint16(0));

        // Balanced addition tree minimizes sequential HCU depth.
        euint8 horiz = FHE.add(FHE.asEuint8(right), FHE.asEuint8(left));
        euint8 vert = FHE.add(FHE.asEuint8(down), FHE.asEuint8(up));
        return FHE.add(horiz, vert);
    }

    /// @notice Converts an encrypted 4-bit tile index (0..15) into a 1-hot `euint16` bitmask.
    function bitMaskFromIndex4(euint8 idx4) internal returns (euint16) {
        // Explicit mask to 0..15 guarantees shift amount < 16 across all FHEVM protocol versions.
        euint8 bounded = FHE.and(idx4, uint8(15));
        return FHE.shl(FHE.asEuint16(uint16(1)), bounded);
    }

    /// @notice Maps a uniform 2-bit encrypted index (0..3) onto the 4 inner core tiles {5, 6, 9, 10}.
    function innerCoreFromIndex2(euint8 idx2) internal returns (euint16) {
        ebool b0 = FHE.ne(FHE.and(idx2, uint8(1)), uint8(0));
        ebool b1 = FHE.ne(FHE.and(idx2, uint8(2)), uint8(0));

        euint16 row1 = FHE.select(b0, FHE.asEuint16(uint16(1 << 6)), FHE.asEuint16(uint16(1 << 5)));
        euint16 row2 = FHE.select(b0, FHE.asEuint16(uint16(1 << 10)), FHE.asEuint16(uint16(1 << 9)));
        return FHE.select(b1, row2, row1);
    }
}
