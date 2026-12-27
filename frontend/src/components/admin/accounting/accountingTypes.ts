import type {
  AccountingEventDto,
  AccountingPaymentDto,
  AccountingSummaryDto,
  ClosingPreviewDto,
  ClosingRecordDto,
  DailyRevenuePointDto,
  PrintJobDto,
  ShopSummaryDto,
  UnpaidReservationDto
} from '../../../api/accounting';

export type AccountingTabId =
  | 'overview'
  | 'payments'
  | 'events'
  | 'print-jobs'
  | 'closing'
  | 'unpaid'
  | 'shop';

export type DatePreset = 'today' | 'week' | 'month' | 'custom';

export interface EventTargetFilter {
  type: string;
  ref: string;
}

export type AccountingTabData = {
  summary: AccountingSummaryDto | null;
  dailyRevenue: DailyRevenuePointDto[];
  payments: AccountingPaymentDto[];
  paymentsCursor: string | number | null;
  paymentsTotalCount: number;
  loadingPayments: boolean;
  loadingMorePayments: boolean;
  events: AccountingEventDto[];
  eventsCursor: string | number | null;
  eventsTotalCount: number;
  loadingEvents: boolean;
  loadingMoreEvents: boolean;
  printJobs: PrintJobDto[];
  loadingPrintJobs: boolean;
  closingPreview: ClosingPreviewDto | null;
  closingsList: ClosingRecordDto[];
  unpaidList: UnpaidReservationDto[];
  unpaidNoShowCount: number;
  loadingUnpaid: boolean;
  shopSummary: ShopSummaryDto | null;
  loadingShop: boolean;
};

export type FormatPaymentMethodFn = (methodKey: string) => string;

export const EVENT_CATEGORY_CHIPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'payment', label: '收款' },
  { key: 'void', label: '作廢' },
  { key: 'refund', label: '退款' },
  { key: 'amount', label: '改金額' },
  { key: 'print', label: '列印' },
  { key: 'setting', label: '設定' },
  { key: 'promo', label: '優惠碼' },
  { key: 'pass', label: '卡券' },
  { key: 'shop', label: '商城' },
  { key: 'member', label: '會員' },
  { key: 'line', label: 'LINE 訊息' },
  { key: 'session', label: '時段' },
  { key: 'prepay', label: '半自助對帳' },
  { key: 'more', label: '更多 (狀態/交班)' }
];

export const EVENT_CATEGORY_LABEL_MAP: Record<string, string> = {
  payment: '收款',
  charge: '收款',
  void: '作廢',
  refund: '退款',
  amount: '改金額',
  amount_change: '改金額',
  print: '列印',
  setting: '設定',
  promo: '優惠碼',
  pass: '卡券',
  shop: '商城',
  member: '會員',
  line: 'LINE 訊息',
  session: '時段',
  prepay: '半自助對帳',
  seating: '現場',
  status: '狀態',
  closing: '交班',
  security: '安全'
};

export function flattenEventObject(obj: unknown, prefix = ''): Record<string, unknown> {
  if (obj === null || obj === undefined) return {};
  if (typeof obj !== 'object') {
    return { [prefix]: obj };
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenEventObject(value, fullKey));
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        result[fullKey] = '[]';
      } else if (value.every((v) => typeof v !== 'object')) {
        result[fullKey] = JSON.stringify(value);
      } else {
        value.forEach((item, idx) => {
          Object.assign(result, flattenEventObject(item, `${fullKey}[${idx}]`));
        });
      }
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

export function formatTaipeiHHMM(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '00:00';
  return new Date(isoOrDate).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = err.response;
    if (resp && typeof resp === 'object' && 'data' in resp && resp.data && typeof resp.data === 'object') {
      const data = resp.data;
      if ('error' in data && typeof data.error === 'string' && data.error) return data.error;
      if ('message' in data && typeof data.message === 'string' && data.message) return data.message;
    }
  }
  return fallback;
}
