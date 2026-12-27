export declare const VALID_SHOWS: string[];
export declare const VALID_ICONS: string[];
export declare const VALID_COLORS: string[];
export declare const VALID_PATTERNS: string[];
export declare const VALID_ROTATIONS: number[];

export declare function calcRectCorners(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotDeg?: number
): number[][];

export declare function buildFloorMap(
  rawLayout?: Record<string, unknown>
): Record<string, unknown>;
