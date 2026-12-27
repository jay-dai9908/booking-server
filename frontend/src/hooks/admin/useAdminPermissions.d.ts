export const MONEY_WRITE: readonly string[];
export const COUPON_WRITE: readonly string[];
export const PASS_GRANT: readonly string[];
export const KIOSK_SETTINGS_WRITE: readonly string[];
export const GLOBAL_SETTING_FIELD_GROUPS: Record<string, readonly string[]>;
export const PERMISSION_LABELS: Record<string, string>;

export function canAdminPermission(
  adminUser: { role?: string; isSuperAdmin?: boolean; permissions?: string[] } | null | undefined,
  permOrList: string | readonly string[]
): boolean;

export function useAdminPermissions(): {
  permissions: string[];
  isSuperAdmin: boolean;
  loading: boolean;
  can: (permOrList: string | readonly string[]) => boolean;
  refresh: () => Promise<unknown>;
};

export default useAdminPermissions;
