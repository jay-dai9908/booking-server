export const SLIDE_WIDTH: number;
export const SLIDE_HEIGHT: number;
export const SLIDE_BYTES: number;

export function rgbaToRgb565(
  imgData: { data: Uint8ClampedArray | Uint8Array; width: number; height: number },
  options?: { dither?: boolean }
): Uint8Array;

export function rgb565ToRgba(
  bytes: Uint8Array,
  width?: number,
  height?: number
): Uint8ClampedArray;
