export function isSettingValueEqual(a: unknown, b: unknown): boolean;
export function diffSettings(
  saved?: Record<string, unknown>,
  draft?: Record<string, unknown>
): Record<string, unknown>;
