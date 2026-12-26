import { computeBill } from '@shared/billing.js';
import type {
  AddonPresetItem,
  BillDraft,
  ComputedBill,
  ComputedPersonBill
} from '@shared/types/billing.js';
import type { CheckoutBillData, PersonHoursData } from './checkoutTypes';

export function computeClientBillFromDraft(
  billData: CheckoutBillData | null,
  draftState: BillDraft | null
): ComputedBill | null {
  if (!billData || !draftState) return billData?.bill || null;
  try {
    const baseInput = (billData.billInput || {}) as Record<string, unknown>;
    const effectivePersons = (billData.persons || (baseInput.effectivePersons as ComputedPersonBill[] | undefined) || []) as Array<
      ComputedPersonBill & {
        billing_start_at?: string | null;
        timer_started_at?: string | null;
        timer_ended_at?: string | null;
        paused_at?: string | null;
        paused_seconds?: number;
        timer?: Record<string, unknown>;
      }
    >;
    const draftPersons = draftState.persons || [];

    const personsInput = effectivePersons.map((p) => {
      const pDraft = draftPersons.find((dp) => dp.person_no === p.person_no);
      return {
        ...p,
        person_no: p.person_no,
        seat_code: p.seat_code,
        status: p.status || 'active',
        mode: pDraft?.mode || 'hourly',
        hours_override: pDraft?.hours_override ?? null,
        int_hours: pDraft?.int_hours ?? null,
        overtime_chip: pDraft?.overtime_chip ?? null,
        addons: pDraft?.addons || [],
        promos: pDraft?.promos || [],
        adjust: pDraft?.adjust || null,
        timer: p.timer || {
          billing_start_at: p.billing_start_at,
          timer_started_at: p.timer_started_at,
          timer_ended_at: p.timer_ended_at,
          paused_at: p.paused_at,
          paused_seconds: p.paused_seconds || 0
        }
      };
    });

    return computeBill({
      ...baseInput,
      now: baseInput.now || Date.now(),
      pricing: baseInput.pricing || billData.pricing || { hourly: 150, unlimited: 750, allow_unlimited: true },
      rules: baseInput.rules || billData.rules || { grace: 10, block: 30, early_leave_mode: 'booked', default_split_mode: 'proportional' },
      discountConfig: baseInput.discountConfig || billData.discountConfig,
      booking: baseInput.booking || billData.booking || { booked_minutes: 0 },
      boards: baseInput.boards || billData.boards || [],
      persons: personsInput,
      orderAddons: draftState.order_addons || [],
      orderPromos: draftState.order_promos || [],
      manualDiscount: draftState.manual_discount || null,
      totalOverride: draftState.total_override || null,
      pendingSupplements: draftState.pending_supplements || [],
      payments: billData.payments || []
    }) as ComputedBill;
  } catch (e) {
    console.error('[CheckoutWorkbench] client computeBill error:', e);
    return billData.bill;
  }
}

export function sendKeepaliveDraftPut(bookingRef: string, currentRev: number, draftToSend: BillDraft, onErr: () => void): void {
  const base = import.meta.env.PROD ? '/api' : 'http://localhost:3001/api';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = sessionStorage.getItem('shiguang_auth_token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const deviceId = localStorage.getItem('sg-device-id');
    if (deviceId) headers['X-Device-Id'] = deviceId;
    const deviceLabel = localStorage.getItem('sg-device-label');
    if (deviceLabel) headers['X-Device-Label'] = encodeURIComponent(deviceLabel);
  } catch {}

  fetch(`${base}/billing/${bookingRef}/draft`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ base_rev: currentRev, draft: draftToSend }),
    keepalive: true,
    credentials: 'include'
  }).catch((err) => {
    console.error('[CheckoutWorkbench] keepalive flush error:', err);
    onErr();
  });
}

export function applyIntHoursDelta(
  prev: BillDraft,
  personNo: number,
  delta: number,
  hoursInfo: PersonHoursData
): BillDraft {
  const pList = [...(prev.persons || [])];
  const idx = pList.findIndex((p) => p.person_no === personNo);
  const curr = idx >= 0 ? pList[idx] : { person_no: personNo };
  const currentInt = curr.int_hours != null
    ? curr.int_hours
    : (curr.hours_override != null ? Math.floor(curr.hours_override) : hoursInfo.defaultIntHours);
  const currentOt = curr.overtime_chip != null
    ? curr.overtime_chip
    : (curr.hours_override != null ? Math.round((curr.hours_override - currentInt) * 10) / 10 : hoursInfo.defaultOvertimeChip);
  const newInt = Math.max(1, Math.min(hoursInfo.bookedHours + 6, currentInt + delta));
  const updated = { ...curr, int_hours: newInt, overtime_chip: currentOt, hours_override: newInt + currentOt };
  if (idx >= 0) pList[idx] = updated;
  else pList.push(updated);
  return { ...prev, persons: pList };
}

export function applyOvertimeChipValue(
  prev: BillDraft,
  personNo: number,
  chipVal: number,
  defaultIntHours: number
): BillDraft {
  const pList = [...(prev.persons || [])];
  const idx = pList.findIndex((p) => p.person_no === personNo);
  const curr = idx >= 0 ? pList[idx] : { person_no: personNo };
  const currentInt = curr.int_hours != null
    ? curr.int_hours
    : (curr.hours_override != null ? Math.floor(curr.hours_override) : defaultIntHours);
  const updated = { ...curr, int_hours: currentInt, overtime_chip: chipVal, hours_override: currentInt + chipVal };
  if (idx >= 0) pList[idx] = updated;
  else pList.push(updated);
  return { ...prev, persons: pList };
}

export function applyPresetAddonToDraft(
  prev: BillDraft,
  addonTarget: 'order' | number,
  preset: Pick<AddonPresetItem, 'name' | 'price'>,
  delta: number,
  hasAnyPaid: boolean
): BillDraft {
  if (addonTarget === 'order') {
    const list = [...(prev.order_addons || [])];
    const existingIdx = list.findIndex((a) => a.name === preset.name && Boolean(a.added_after_payment) === Boolean(hasAnyPaid));
    if (existingIdx >= 0) {
      list[existingIdx] = { ...list[existingIdx], qty: Math.min(99, (Number(list[existingIdx].qty) || 0) + delta) };
    } else {
      list.push({
        key: `order-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: preset.name,
        price: Number(preset.price) || 0,
        qty: delta,
        added_after_payment: hasAnyPaid,
        include_paid: false,
        split: { mode: prev.split_mode || 'proportional' },
        split_mode: prev.split_mode || 'proportional'
      });
    }
    return { ...prev, order_addons: list };
  }
  const pNo = Number(addonTarget);
  const pList = [...(prev.persons || [])];
  const idx = pList.findIndex((p) => p.person_no === pNo);
  const curr = idx >= 0 ? pList[idx] : { person_no: pNo, addons: [] };
  const aList = [...(curr.addons || [])];
  const existingIdx = aList.findIndex((a) => a.name === preset.name);
  if (existingIdx >= 0) {
    aList[existingIdx] = { ...aList[existingIdx], qty: Math.min(99, (Number(aList[existingIdx].qty) || 0) + delta) };
  } else {
    aList.push({
      key: `p${pNo}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: preset.name,
      price: Number(preset.price) || 0,
      qty: delta
    });
  }
  const updated = { ...curr, addons: aList };
  if (idx >= 0) pList[idx] = updated;
  else pList.push(updated);
  return { ...prev, persons: pList };
}
