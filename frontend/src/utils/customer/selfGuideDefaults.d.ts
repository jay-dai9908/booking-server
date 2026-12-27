export interface SelfGuideSlotSpec {
  slot_key: string;
  group: string;
  priority: string;
  priorityLabel: string;
  title: string;
  shortTitle: string;
  where: string;
  ratio: string;
  shootTip: string;
  customerCaption: string;
  defaultAsset: string | null;
}

export interface SelfGuideConfigDefaults {
  wifi_ssid: string;
  wifi_password: string;
  iron_pickup_note: string;
  food_rule: string;
  smart_board_guide_enabled: boolean;
  external_5f_guide_enabled: boolean;
  hidden_slots: string[];
  departure_checklist: string[];
  [key: string]: unknown;
}

export const DEFAULT_DEPARTURE_CHECKLIST: readonly string[];
export const DEFAULT_GUIDE_CONFIG: SelfGuideConfigDefaults;
export const SELF_GUIDE_SLOTS: SelfGuideSlotSpec[];

export function resolveSelfGuideAssetUrl(rawUrl?: string | null): string;
export function invalidatePublicSelfGuideCache(): void;
export function fetchPublicSelfGuide(opts?: { force?: boolean }): Promise<Record<string, unknown>>;
