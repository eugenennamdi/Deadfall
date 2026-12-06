export const GRID_SIZE = 4;
export const TILE_COUNT = 16;

export const PERIMETER_MASK = 0xf99f;
export const INNER_MASK = 0x0660;

export const INNER_TILES = [5, 6, 9, 10] as const;
export const PERIMETER_TILES = [0, 1, 2, 3, 4, 7, 8, 11, 12, 13, 14, 15] as const;

const COL_LABELS = ["A", "B", "C", "D"] as const;

export function tileRow(tile: number): number {
  return Math.floor(tile / GRID_SIZE);
}

export function tileCol(tile: number): number {
  return tile % GRID_SIZE;
}

export function tileCoord(tile: number): string {
  return `${COL_LABELS[tileCol(tile)]}${tileRow(tile) + 1}`;
}

export function tileToBit(tile: number): bigint {
  return 1n << BigInt(tile);
}

export function isPerimeterTile(tile: number): boolean {
  return ((1 << tile) & PERIMETER_MASK) !== 0;
}

export function isInnerTile(tile: number): boolean {
  return ((1 << tile) & INNER_MASK) !== 0;
}

export function isOrthogonallyAdjacent(a: number, b: number): boolean {
  const dr = Math.abs(tileRow(a) - tileRow(b));
  const dc = Math.abs(tileCol(a) - tileCol(b));
  return dr + dc === 1;
}

export function maskToTiles(mask: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < TILE_COUNT; i++) {
    if ((mask & (1 << i)) !== 0) out.push(i);
  }
  return out;
}

export function tilesToMask(tiles: number[]): number {
  return tiles.reduce((acc, t) => acc | (1 << t), 0);
}

export function formatMaskHex(mask: number): string {
  return `0x${(mask & 0xffff).toString(16).toUpperCase().padStart(4, "0")}`;
}

export function validateRaidPath(steps: number[]): { valid: boolean; reason?: string } {
  if (steps.length !== 4) {
    return { valid: false, reason: `Select ${4 - steps.length} more tile${steps.length === 3 ? "" : "s"}` };
  }
  if (!isPerimeterTile(steps[0]!)) {
    return { valid: false, reason: "Step 1 must enter on a highlighted perimeter tile" };
  }
  for (let i = 1; i < 4; i++) {
    if (!isOrthogonallyAdjacent(steps[i - 1]!, steps[i]!)) {
      return { valid: false, reason: `Step ${i + 1} must be orthogonally adjacent to Step ${i}` };
    }
  }
  return { valid: true };
}

export function getValidNextTiles(steps: number[]): Set<number> {
  if (steps.length === 0) {
    return new Set(PERIMETER_TILES);
  }
  if (steps.length >= 4) {
    return new Set();
  }
  const last = steps[steps.length - 1]!;
  const next = new Set<number>();
  for (let t = 0; t < TILE_COUNT; t++) {
    if (isOrthogonallyAdjacent(last, t)) {
      next.add(t);
    }
  }
  return next;
}

/** Exact JS twin of GridMath.countAdjacentBits: counts set bits in `mask` orthogonally adjacent to `tile` (0..4). */
export function countAdjacentBits(tile: number, mask: number): number {
  const r = tileRow(tile);
  const c = tileCol(tile);
  let count = 0;
  if (c < 3 && (mask & (1 << (tile + 1))) !== 0) count++;
  if (c > 0 && (mask & (1 << (tile - 1))) !== 0) count++;
  if (r < 3 && (mask & (1 << (tile + 4))) !== 0) count++;
  if (r > 0 && (mask & (1 << (tile - 4))) !== 0) count++;
  return count;
}

/** Returns remaining unsearched inner Core Zone tiles (subset of {5, 6, 9, 10}) for live crack probability deduction. */
export function getRemainingCoreCandidates(safeMask: number, trapMask: number): number[] {
  const searched = safeMask | trapMask;
  return INNER_TILES.filter((t) => (searched & (1 << t)) === 0);
}
