import type {
  HistoryEquipmentDto,
  HistoryPassDto,
  HistoryReservationDto
} from '../../../api/history';
import type { PillVariant } from '../Pill';
import { formatDateTime, formatYMD } from '../../../utils/customer/format';
import { boardDiscountNote } from '../../../utils/customer/discountText';
import { taipeiToday } from '../../../utils/customer/taipeiTime';

export const QUICK_TAGS: readonly string[] = ['第一次玩', '有小孩同行', '生日慶祝', '希望坐一起'];

export type HistoryTabId = 'bookings' | 'orders' | 'passes';

export interface ActiveBarcodeData {
  ref?: string;
  summary?: string;
  isPass?: boolean;
  passCode?: string;
  passName?: string;
}

export interface CopyFallbackState {
  title?: string;
  text: string;
  lineShareText: string;
}

export function isTodayReservation(res: HistoryReservationDto | null | undefined, now: Date = new Date()): boolean {
  if (!res) return false;
  const rawDate = res.session_date || res.session?.session_date;
  if (!rawDate) return false;
  return formatYMD(rawDate) === taipeiToday(now);
}

export function isSelfEntryCleared(r: HistoryReservationDto | null | undefined): boolean {
  if (!r) return false;
  return (
    r.prepay?.status === 'verified' ||
    r.prepay?.status === 'pay_at_store' ||
    r.billing?.status === 'paid' ||
    r.billing?.status === 'waived' ||
    r.billing_status === 'paid' ||
    r.billing_status === 'waived'
  );
}

export function formatBoardDetails(
  e: HistoryEquipmentDto,
  resStartTime?: string | null,
  discountConfig: Record<string, unknown> | null = null
): { timeStr: string; hours: number; discountNote: string } {
  let startT = '';
  let endT = '';
  let hours = e.rental_hours || 0;
  if (Array.isArray(e.covered_sessions) && e.covered_sessions.length > 0) {
    const firstCovered = e.covered_sessions[0];
    const lastCovered = e.covered_sessions[e.covered_sessions.length - 1];
    startT = firstCovered.includes('-') ? firstCovered.split('-')[0] : firstCovered;
    endT = lastCovered.includes('-') ? lastCovered.split('-')[1] : lastCovered;
    hours = e.covered_sessions.length;
  } else if ((e.start_time || resStartTime) && e.rental_hours) {
    const baseStart = e.start_time || resStartTime || '';
    const [sh, sm] = baseStart.split(':').map(Number);
    startT = baseStart;
    const eh = sh + (e.rental_hours || 0);
    endT = `${String(eh).padStart(2, '0')}:${String(sm || 0).padStart(2, '0')}`;
  }
  let timeStr = '';
  if (startT && endT) {
    timeStr = `${startT} 到 ${endT} · ${hours} 小時`;
  } else if (hours) {
    timeStr = `${hours} 小時`;
  }
  const discountNote = discountConfig ? (boardDiscountNote(hours, discountConfig) || '') : '';
  return { timeStr, hours, discountNote };
}

export function formatBoardTimeRange(e: HistoryEquipmentDto, resStartTime?: string | null): string {
  return formatBoardDetails(e, resStartTime).timeStr;
}

export function resolvePassDisplayStatus(p: HistoryPassDto): string {
  if (p.display_status) return p.display_status;
  if (p.status === 'REVOKED') return 'revoked';
  if (p.payment_status === 'pending_payment') return 'unpaid';
  if (p.status === 'EXPIRED') return 'expired';
  if (p.status === 'EXHAUSTED') return 'used_up';
  return 'usable';
}

export function resolvePassPill(
  p: HistoryPassDto,
  displayStatus: string,
  serverNow: Date
): { pillVariant: PillVariant; pillText: string } {
  let pillVariant: PillVariant = 'full';
  let pillText = '已用完';
  if (displayStatus === 'usable') {
    if (p.expires_at) {
      const expDt = new Date(p.expires_at);
      const diffDays = Math.ceil((expDt.getTime() - serverNow.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays <= 14 && diffDays >= 0) {
        pillVariant = 'low';
        pillText = `剩 ${diffDays} 天`;
      } else {
        pillVariant = 'ok';
        pillText = '可使用';
      }
    } else {
      pillVariant = 'ok';
      pillText = '可使用';
    }
  } else if (displayStatus === 'unpaid') {
    pillVariant = 'low';
    pillText = '待付款';
  } else if (displayStatus === 'expired') {
    pillText = '已過期';
  } else if (displayStatus === 'revoked') {
    pillText = '已停用';
  }
  return { pillVariant, pillText };
}

export function buildPassDetailsText(p: HistoryPassDto): string {
  const details: string[] = [];
  if (!p.expires_at) {
    details.push('無使用期限');
  } else if (p.pass_type === 'MONTHLY_PASS' || p.pass_type === 'TIME_PASS') {
    details.push(`${formatDateTime(p.created_at, 'yyyy/MM/dd')} 到 ${formatDateTime(p.expires_at, 'yyyy/MM/dd')}`);
  } else {
    details.push(`有效至 ${formatDateTime(p.expires_at, 'yyyy/MM/dd')}`);
  }

  if (p.order_product_name) {
    const prefix = /^[0-9A-Za-z]/.test(p.order_product_name) ? '購買 ' : '購買';
    details.push(`${prefix}${p.order_product_name}贈送`);
  } else if (p.order_ref) {
    details.push('購買商品贈送');
  }

  if (p.day_restriction === 'WEEKDAY_ONLY') details.push('僅限平日');
  if (p.day_restriction === 'WEEKEND_ONLY') details.push('僅限假日');
  if (p.pass_type === 'DISCOUNT_VOUCHER') details.push('結帳時出示條碼使用');

  return details.join(' · ');
}

export function extractHistoryApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { message?: string; error?: string } } }).response;
    const msg = resp?.data?.message || resp?.data?.error;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}
