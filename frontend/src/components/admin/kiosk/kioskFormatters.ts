import type { AxiosError } from 'axios';

export const KIOSK_TAB_ALIAS: Readonly<Record<string, string>> = Object.freeze({
  overview: 'overview',
  devices: 'overview',
  settings: 'overview',
  carousel: 'carousel',
  firmware: 'firmware',
  logs: 'logs',
  guide: 'guide'
});

export function resolveKioskTab(rawTab: string | null | undefined): string {
  if (!rawTab) return '';
  return KIOSK_TAB_ALIAS[String(rawTab).trim().toLowerCase()] || '';
}

export const MODE_LABELS: Record<string, string> = {
  self: '半自助日',
  normal: '一般營業日',
  closed: '今日公休'
};

export interface RulesFormState {
  early_minutes: number | string;
  after_close_minutes: number | string;
  prepay_deadline_hour: number | string;
  max_unpaid_self_bookings: number | string;
}

export interface ContactFormState {
  line_url: string;
  line_id: string;
}

export interface GuideFormState {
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

export interface NoticeState {
  type: 'success' | 'error';
  text: string;
}

export function formatSignal(rssi: number | null | undefined): string {
  if (rssi === null || rssi === undefined || Number.isNaN(Number(rssi))) return '未知';
  const val = Number(rssi);
  if (val >= -65) return `良好 (${val} dBm)`;
  if (val >= -78) return `普通 (${val} dBm)`;
  return `弱 (${val} dBm)`;
}

export function formatUptime(uptimeSec: number | null | undefined): string {
  if (uptimeSec === null || uptimeSec === undefined || Number.isNaN(Number(uptimeSec))) return '—';
  const totalSec = Math.max(0, Math.floor(Number(uptimeSec)));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小時`;
  if (hours > 0) return `${hours} 小時 ${mins} 分`;
  return `${mins} 分鐘`;
}

export function formatTaipeiDateTime(iso: string | null | undefined, withDate = true): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return withDate ? `${map.month}/${map.day} ${map.hour}:${map.minute}` : `${map.hour}:${map.minute}`;
}

export function formatRelativeSync(iso: string | null | undefined): string {
  if (!iso) return '從未同步';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '—';
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec} 秒前`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} 分鐘前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} 小時前`;
  return formatTaipeiDateTime(iso, true);
}

export function getKioskErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosError<{ error?: string; message?: string }> | null | undefined;
  return axiosErr?.response?.data?.error || axiosErr?.response?.data?.message || fallback;
}
