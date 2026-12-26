// shared/billing.js
// 帳單計算、分攤（最大餘數法）、收費時數與狀態判定（純函式）

import { blocksBy1030, floorMinutes, formatTimerHMM, formatBillingHours } from './time.js';
import { calculateBoardTotal } from './boardPricing.js';
import { splitAmount } from './splitAmount.js';
import { computePromoDiscount } from './promo.js';
import { PAYMENT_METHOD_LABELS } from './paymentMethods.js';

export { splitAmount, PAYMENT_METHOD_LABELS };

  /**
   * 顯示品名替換：把「洞洞板」替換為「智能板」
   * @param {string} name
   * @returns {string}
   */
  export function displayBoardName(name) {
    if (typeof name !== 'string') return '';
    return name.replace(/洞洞板/g, '智能板');
  }

  /**
   * 舊版整單優惠計算路徑（無 rule_v 的舊草稿，保留原本行為以維持半自助對帳相容）
   */
  function legacyOrderPromo({ op, promoTargetUnpaid, unpaidPersons, allowedPersonNos, distributeOrderItem }) {
    if (op.discount_type === 'percentage') {
      for (const up of promoTargetUnpaid) {
        let base = up.base_amount;
        if (op.target_scope === 'seating') base = up.entry.amount;
        else if (op.target_scope === 'equipment') base = up.board.amount;
        const d = Math.round((base * (Number(op.discount_value) || 0)) / 100);
        up.promos.push({ code: op.code, name: op.name, amount: -d });
      }
      return;
    }
    if (op.discount_type === 'fixed_per_pax') {
      for (const up of promoTargetUnpaid) {
        up.promos.push({ code: op.code, name: op.name, amount: -Math.min(up.base_amount, Number(op.discount_value) || 0) });
      }
      return;
    }
    let promoDiscount = Number(op.discount_value) || 0;
    if (op.max_discount_amount) {
      promoDiscount = Math.min(promoDiscount, op.max_discount_amount);
    }
    distributeOrderItem({
      source_key: `promo:${op.code}`,
      label: op.name || op.code,
      totalAmount: -promoDiscount,
      splitMode: op.split?.mode || op.split_mode || 'proportional',
      targetPersonNo: op.split?.person_no || op.target_person_no || op.person_no,
      scope: op.target_scope || 'all',
      allowedPersonNos
    });
  }

/**
 * 計算單一客人的已付金額、已退金額、最多可退上限 (Round 21 Item 1)
 * @param {Array} payments - 預約的所有付款紀錄
 * @param {number} personNo - 客人編號
 * @returns {{ paid_amount: number, refunded_amount: number, max_refundable: number, pass_refundable: Array<{ payment_id: number, payment_no: string | null, user_pass_id: number | null, plan_name: string, units: number, units_refunded: number, remaining_units: number, value: number }> }}
 */
export function calculatePersonRefundInfo(payments = [], personNo) {
  const pNo = Number(personNo);
  const validPayments = (payments || []).filter(p => p.status === 'valid');

  let paidTotal = 0;
  let refundedTotal = 0;
  const passRefundable = [];

  for (const p of validPayments) {
    const personNos = Array.isArray(p.person_nos) ? p.person_nos : [];
    if (!personNos.includes(pNo)) continue;

    if (p.method === 'pass') {
      if (p.kind === 'charge') {
        const pj = Array.isArray(p.pass_json)
          ? (p.pass_json.find(x => Number(x?.person_no) === pNo) || p.pass_json[0])
          : null;
        const origUnits = Math.max(1, Number(pj?.units || 1));
        const origValue = Number(pj?.value ?? p.amount) || 0;
        const unitsRefunded = validPayments
          .filter(r => r.kind === 'refund' && r.method === 'pass' && r.related_payment_id === p.id)
          .reduce((s, r) => s + (Number(r.breakdown_json?.restored_units ?? origUnits) || 0), 0);
        const clampedRefunded = Math.min(origUnits, Math.max(0, unitsRefunded));
        passRefundable.push({
          payment_id: p.id,
          payment_no: p.payment_no || null,
          user_pass_id: pj?.user_pass_id || null,
          plan_name: pj?.plan_name || '卡券',
          units: origUnits,
          units_refunded: clampedRefunded,
          remaining_units: Math.max(0, origUnits - clampedRefunded),
          value: origValue
        });
      }
      continue;
    }

    if (p.kind === 'refund') {
      refundedTotal += Number(p.amount) || 0;
    } else if (p.kind === 'supplement') {
      paidTotal += Number(p.amount) || 0;
    } else if (p.kind === 'charge') {
      if (personNos.length === 1) {
        paidTotal += Number(p.amount) || 0;
      } else if (Array.isArray(p.breakdown_json?.persons) && p.breakdown_json.persons.length > 0) {
        const bpPersons = p.breakdown_json.persons;
        const bpItems = personNos.map(no => {
          const bp = bpPersons.find(x => x.person_no === no);
          const val = Number(bp?.amount != null ? bp.amount : bp?.total) || 0;
          return { person_no: no, weight: val };
        });
        const bpSum = bpItems.reduce((s, it) => s + it.weight, 0);

        if (bpSum === p.amount) {
          const match = bpItems.find(it => it.person_no === pNo);
          paidTotal += (match?.weight || 0);
        } else if (bpSum > 0) {
          const splits = splitAmount(p.amount, bpItems);
          const match = splits.find(s => s.person_no === pNo);
          paidTotal += (match?.amount || 0);
        } else {
          const items = personNos.map(no => ({ person_no: no, weight: 1 }));
          const splits = splitAmount(p.amount, items);
          const match = splits.find(s => s.person_no === pNo);
          paidTotal += (match?.amount || 0);
        }
      } else {
        const items = personNos.map(no => ({ person_no: no, weight: 1 }));
        const splits = splitAmount(p.amount, items);
        const match = splits.find(s => s.person_no === pNo);
        paidTotal += (match?.amount || 0);
      }
    }
  }

  const maxRefundable = Math.max(0, paidTotal - refundedTotal);

  return {
    paid_amount: paidTotal,
    refunded_amount: refundedTotal,
    max_refundable: maxRefundable,
    pass_refundable: passRefundable
  };
}

/**
 * 計算單一位客人的入場收費時數與入場費（Section 4.3）
 * @param {object} params
 * @param {number} params.bookedMinutes - 預約時數（分鐘）
 * @param {number|null} [params.actualMinutes] - 實際時間（分鐘），若無計時紀錄為 null
 * @param {number} [params.pausedMinutes=0] - 暫停時間（分鐘）
 * @param {string} [params.mode='hourly'] - 'hourly' | 'unlimited'
 * @param {number|null} [params.hoursOverride=null] - 手動時數
 * @param {object} params.pricing - { hourly, unlimited, allow_unlimited, day_type }
 * @param {object} [params.rules] - { grace, block, early_leave_mode }
 * @returns {{ hours: number, amount: number, mode: string, isCapped: boolean, actual_minutes: number | null, paused_minutes: number, booked_minutes: number, explain: string, explainDetail?: string }}
 */
export function computeEntry({
  bookedMinutes,
  actualMinutes = null,
  pausedMinutes = 0,
  mode = 'hourly',
  hoursOverride = null,
  pricing = { hourly: 150, unlimited: 750, allow_unlimited: true },
  rules = { grace: 10, block: 30, early_leave_mode: 'booked' }
}) {
  const booked = Math.max(0, (Number(bookedMinutes) || 0) / 60);
  let hours = booked;
  let isManual = false;
  let isEarlyLeave = false;
  let isInGrace = false;
  let isOvertime = false;
  let overtimeMinutes = 0;

  if (hoursOverride != null) {
    hours = Math.max(0.5, Number(hoursOverride) || 0.5);
    isManual = true;
  } else if (actualMinutes == null) {
    hours = booked;
  } else {
    const act = Math.max(0, actualMinutes);
    const over = act - (Number(bookedMinutes) || 0);

    if (over > 0) {
      isOvertime = true;
      overtimeMinutes = over;
      hours = booked + blocksBy1030(over, rules) * 0.5;
    } else if (rules.early_leave_mode === 'booked') {
      hours = booked;
      if (act < (Number(bookedMinutes) || 0)) {
        if (Math.abs(over) <= (rules.grace || 10)) {
          isInGrace = true;
        } else {
          isEarlyLeave = true;
        }
      }
    } else {
      // actual mode
      hours = Math.max(1, blocksBy1030(act, rules) * 0.5);
      isEarlyLeave = true;
    }
  }

  const rawHourly = pricing.hourly ?? 150;
  const parsedHourly = Number(rawHourly);
  const hourlyPrice = Number.isFinite(parsedHourly) ? parsedHourly : 150;
  const rawUnlimited = pricing.unlimited ?? 750;
  const parsedUnlimited = Number(rawUnlimited);
  const unlimitedPrice = Number.isFinite(parsedUnlimited) ? parsedUnlimited : 750;
  const allowUnlimited = pricing.allow_unlimited !== false;

  const hourlyCost = Math.round(hours * hourlyPrice);
  const capped = allowUnlimited && hourlyCost >= unlimitedPrice;
  const isUnlimitedMode = (mode === 'unlimited' && allowUnlimited) || capped;
  const amount = isUnlimitedMode ? unlimitedPrice : hourlyCost;

  // 說明文字模板（逐字照抄 4.3.4）
  let explain = '';
  let explainDetail = '';

  const pauseText = pausedMinutes > 0 ? `（已扣暫停 ${pausedMinutes} 分）` : '';

  if (isManual) {
    explain = `收 ${formatBillingHours(hours)}（手動）`;
  } else if (actualMinutes == null) {
    explain = `沒有計時紀錄，照預約收 ${formatBillingHours(booked)}`;
  } else if (isUnlimitedMode) {
    explain = capped ? `達封頂，改收不限時 NT$${unlimitedPrice}` : `不限時 NT$${unlimitedPrice}`;
    explainDetail = `計時 ${formatTimerHMM(actualMinutes)}${pauseText}`;
  } else if (isOvertime) {
    explain = `計時 ${formatTimerHMM(actualMinutes)} → 收 ${formatBillingHours(hours)}`;
    const addedHours = hours - booked;
    explainDetail = `超過預約 ${overtimeMinutes} 分：扣寬限 ${rules.grace || 10} 分後加 ${addedHours} 小時${pauseText}`;
  } else if (isEarlyLeave) {
    explain = `計時 ${formatTimerHMM(actualMinutes)} → 提早離開，照預約收 ${formatBillingHours(booked)}${pauseText}`;
  } else if (isInGrace) {
    explain = `計時 ${formatTimerHMM(actualMinutes)} → 收 ${formatBillingHours(hours)}（寬限 ${rules.grace || 10} 分內）${pauseText}`;
  } else {
    explain = `計時 ${formatTimerHMM(actualMinutes)} → 收 ${formatBillingHours(hours)}${pauseText}`;
  }

  return {
    hours,
    amount,
    mode: isUnlimitedMode ? 'unlimited' : 'hourly',
    isCapped: capped,
    actual_minutes: actualMinutes,
    paused_minutes: pausedMinutes,
    booked_minutes: Number(bookedMinutes) || 0,
    explain,
    explainDetail: explainDetail || undefined
  };
}

/**
 * 完整帳單計算（Section 4.5）
 * @param {object} params
 * @returns {object} bill
 */
export function computeBill({
  now = Date.now(),
  pricing = { hourly: 150, unlimited: 750, allow_unlimited: true, day_type: 'weekday' },
  rules = { grace: 10, block: 30, early_leave_mode: 'booked', default_split_mode: 'proportional' },
  discountConfig,
  booking = { start_at: null, end_at: null, booked_minutes: 0, is_walk_in: false },
  persons = [],
  boards = [],
  orderAddons = [],
  orderPromos = [],
  manualDiscount = null,
  totalOverride = null,
  payments = [],
  pendingSupplements = []
}) {
  const activePersons = persons.filter(p => p.status !== 'removed');
  const validPayments = (payments || []).filter(p => p.status === 'valid');

  // Identify paid persons and their frozen breakdown snapshot (Section 4.5.5)
  const paidSnapshotByPerson = new Map();
  for (const pay of validPayments) {
    if (pay.kind === 'charge' || pay.kind === 'waive') {
      const snapPersons = pay.breakdown_json?.persons || [];
      for (const sp of snapPersons) {
        paidSnapshotByPerson.set(sp.person_no, sp);
      }
    }
  }

  // Pre-calculate smart board totals for each board unit
  const nowIso = new Date(typeof now === 'number' ? now : new Date(now).getTime()).toISOString();
  const boardUnitMap = new Map(); // unit_group -> calculated board object
  for (const b of (boards || [])) {
    const segs = Array.isArray(b.segments) ? b.segments : [];
    const normalizedSegs = segs.map((s) => {
      if (s?.start_at && !s?.end_at && !s?.effective_end_at && !s?.planned_end_at && s?.hours == null && s?.ended_reason !== 'person_removed') {
        return { ...s, effective_end_at: nowIso };
      }
      return s;
    });
    const calc = calculateBoardTotal({
      segments: normalizedSegs,
      pauses: b.pauses || [],
      discountConfig,
      now,
      dailyCap: b.daily_cap ?? b.dailyCap ?? null,
      graceMinutes: rules?.board_swap_grace_minutes ?? pricing?.board_swap_grace_minutes ?? 10
    });
    const total = b.fixed_total != null ? b.fixed_total : calc.total;
    const activeSegs = normalizedSegs.filter(s => s?.ended_reason !== 'person_removed');
    const allReturned = activeSegs.length > 0 && activeSegs.every(s => Boolean(s?.end_at || s?.ended_reason === 'returned'));
    const computedUntil = allReturned
      ? (activeSegs
          .map(s => s?.end_at || s?.effective_end_at || s?.planned_end_at)
          .filter(Boolean)
          .sort()
          .pop() || nowIso)
      : nowIso;
    const labelName = activeSegs.map(s => displayBoardName(s?.name || '智能板')).filter(Boolean).join(' / ') || '智能板加租';
    boardUnitMap.set(b.unit_group, {
      ...b,
      ...calc,
      total,
      computed_until: computedUntil,
      board_label: labelName
    });
  }

  const normalizedPendingSupplements = (pendingSupplements || []).map(ps => ({
    ...ps,
    source_type: ps.source_type || (String(ps.source_key || '').startsWith('board:') ? 'board_addon' : 'order_item')
  }));

  // 1. Calculate each person's entry, board, and personal addons
  const computedPersons = [];
  for (const p of activePersons) {
    const pNo = p.person_no;
    const frozenSnap = paidSnapshotByPerson.get(pNo);

    if (frozenSnap) {
      // FROZEN: Use breakdown from snapshot exactly!
      const baseAmt = frozenSnap.base_amount ?? (
        (Number(frozenSnap.entry?.amount) || 0) +
        (Number(frozenSnap.board?.amount) || 0) +
        (frozenSnap.addons || []).reduce((s, a) => s + (Number(a.subtotal) || Number(a.price) || 0), 0)
      );
      computedPersons.push({
        ...frozenSnap,
        entry: frozenSnap.entry || { mode: 'hourly', hours: 0, amount: 0 },
        board: frozenSnap.board || { amount: 0, units: [] },
        addons: frozenSnap.addons || [],
        shares: frozenSnap.shares || [],
        promos: frozenSnap.promos || [],
        base_amount: baseAmt,
        is_paid: true,
        is_frozen: true
      });

      // Reserved mechanism for Round 40 (`board_addon`):
      // When a paid (frozen) person rents an extra smart board (`unit_group` not present in `frozenSnap.board.units`,
      // or explicitly marked `added_after_payment: true`), it becomes a live `board_addon` pending supplement:
      // - source_key = `board:${unit_group}`
      // - Amount is NEVER frozen in a fixed snapshot: returned boards compute up to return time; unreturned boards
      //   compute up to `now` at billing/supplement time (applying 10/30 block rounding, buy-N-get-M, and daily cap).
      // - Step 4b below subtracts any valid supplement payments whose `breakdown_json.pending_items` match `(person_no, source_key)`.
      const frozenBoardGroups = new Set((frozenSnap.board?.units || []).map(u => u?.unit_group).filter(Boolean));
      const isFrozenMissingUnits = (frozenSnap.board?.amount || 0) > 0 && !(frozenSnap.board?.units?.length > 0);
      const existingPendingKeys = new Set(normalizedPendingSupplements.map(ps => ps.source_key).filter(Boolean));
      const activeAfterPaymentBoards = [];
      for (const b of (boards || [])) {
        const bPersonNo = b.person_no ?? (activePersons[0]?.person_no || 1);
        if (bPersonNo !== pNo) continue;
        const isPostPaymentBoard = b.added_after_payment === true || (!frozenBoardGroups.has(b.unit_group) && !isFrozenMissingUnits);
        if (!isPostPaymentBoard) continue;
        const sourceKey = `board:${b.unit_group}`;
        if (b.unreturned_after_payment === true && !existingPendingKeys.has(sourceKey)) {
          const activeSeg = (b.segments || []).find(s => !s?.end_at && s?.ended_reason !== 'returned' && s?.ended_reason !== 'person_removed') || (b.segments || [])[0];
          activeAfterPaymentBoards.push({
            unit_group: b.unit_group,
            board_label: displayBoardName(activeSeg?.name || '智能板'),
            start_at: activeSeg?.start_at || null
          });
          continue;
        }
        if (existingPendingKeys.has(sourceKey)) continue;
        const bCalc = boardUnitMap.get(b.unit_group);
        if (bCalc && bCalc.total > 0) {
          normalizedPendingSupplements.push({
            person_no: pNo,
            source_key: sourceKey,
            source_type: 'board_addon',
            label: bCalc.board_label,
            amount: bCalc.total,
            computed_until: bCalc.computed_until
          });
        }
      }
      if (activeAfterPaymentBoards.length > 0) {
        computedPersons[computedPersons.length - 1].active_after_payment_boards = activeAfterPaymentBoards;
      }
      continue;
    }

    // Unpaid person: Compute dynamically
    // Timer calculation
    let actualMinutes = null;
    let pausedMinutes = 0;
    if (p.timer?.timer_started_at) {
      const startAt = new Date(p.timer.billing_start_at || booking.start_at || p.timer.timer_started_at).getTime();
      const endAt = p.timer.timer_ended_at ? new Date(p.timer.timer_ended_at).getTime() : now;
      pausedMinutes = Math.floor((p.timer.paused_seconds || 0) / 60);
      if (p.timer.paused_at && !p.timer.timer_ended_at) {
        const currentlyPausedMs = Math.max(0, now - new Date(p.timer.paused_at).getTime());
        pausedMinutes += Math.floor(currentlyPausedMs / 60000);
      }
      const rawElapsed = Math.max(0, endAt - startAt);
      actualMinutes = Math.max(0, floorMinutes(rawElapsed) - pausedMinutes);
    }

    const entry = computeEntry({
      bookedMinutes: booking.booked_minutes || 0,
      actualMinutes,
      pausedMinutes,
      mode: p.mode || 'hourly',
      hoursOverride: p.hours_override,
      pricing,
      rules
    });

    // Boards belonging to this person
    const personBoards = [];
    let boardAmount = 0;
    for (const b of boards || []) {
      const bPersonNo = b.person_no ?? (activePersons[0]?.person_no || 1);
      if (bPersonNo === pNo) {
        const bCalc = boardUnitMap.get(b.unit_group);
        if (bCalc) {
          personBoards.push(bCalc);
          boardAmount += bCalc.total;
        }
      }
    }

    // Personal addons
    const personalAddons = (p.addons || []).map(a => ({
      key: a.key,
      name: a.name,
      price: Number(a.price) || 0,
      qty: Number(a.qty) || 1,
      subtotal: (Number(a.price) || 0) * (Number(a.qty) || 1)
    }));
    const personalAddonAmount = personalAddons.reduce((s, a) => s + a.subtotal, 0);

    const base_i = entry.amount + boardAmount + personalAddonAmount;

    computedPersons.push({
      person_no: pNo,
      seat_code: p.seat_code,
      label: `第 ${pNo} 位`,
      is_paid: false,
      is_frozen: false,
      entry,
      board: {
        amount: boardAmount,
        units: personBoards
      },
      addons: personalAddons,
      base_amount: base_i,
      shares: [],
      promos: [],
      adjust: p.adjust || null,
      total: 0
    });
  }

  // 2. Distribute Order-level shared items
  const unpaidPersons = computedPersons.filter(p => !p.is_frozen);
  const paidPersons = computedPersons.filter(p => p.is_frozen);

  // Helper to split an order item among persons
  const distributeOrderItem = ({
    source_key,
    label,
    totalAmount,
    splitMode = rules.default_split_mode || 'proportional',
    targetPersonNo = null,
    scope = 'all',
    addedAfterPayment = false,
    includePaid = false,
    allowedPersonNos = null
  }) => {
    if (totalAmount === 0) return;

    // Check how much was already frozen in paid snapshots
    let frozenAllocated = 0;
    for (const pp of paidPersons) {
      const prevShare = pp.shares?.find(s => s.source_key === source_key);
      if (prevShare) {
        frozenAllocated += prevShare.amount;
      }
    }

    if (!addedAfterPayment) {
      const targetUnpaid = Array.isArray(allowedPersonNos)
        ? unpaidPersons.filter(p => allowedPersonNos.includes(Number(p.person_no)))
        : unpaidPersons;

      // Standard item: remaining amount goes to unpaid persons
      const remainingAmount = totalAmount - frozenAllocated;
      if (remainingAmount === 0 || targetUnpaid.length === 0) return;

      let weights = [];
      if (splitMode === 'even') {
        weights = targetUnpaid.map(p => ({ person_no: p.person_no, weight: 1 }));
      } else if (splitMode === 'first') {
        const first = targetUnpaid[0];
        weights = targetUnpaid.map(p => ({ person_no: p.person_no, weight: p.person_no === first.person_no ? 1 : 0 }));
      } else if (splitMode === 'person' && targetPersonNo != null) {
        weights = targetUnpaid.map(p => ({ person_no: p.person_no, weight: p.person_no === targetPersonNo ? 1 : 0 }));
      } else {
        // Proportional based on scope
        weights = targetUnpaid.map(p => {
          let w = p.base_amount || 0;
          if (scope === 'seating') w = p.entry.amount;
          else if (scope === 'equipment') w = p.board.amount;
          return { person_no: p.person_no, weight: Math.max(0, w) };
        });
      }

      const splitResults = splitAmount(remainingAmount, weights);
      for (const res of splitResults) {
        const p = targetUnpaid.find(u => u.person_no === res.person_no);
        if (p) {
          p.shares.push({ source_key, label, amount: res.amount });
        }
      }
    } else {
      // Added after payment (Section 4.5.5)
      if (splitMode === 'person' && targetPersonNo != null) {
        const isPaidTarget = paidPersons.find(p => p.person_no === targetPersonNo);
        if (isPaidTarget) {
          normalizedPendingSupplements.push({
            person_no: targetPersonNo,
            source_key,
            source_type: 'order_item',
            label,
            amount: totalAmount
          });
        } else {
          const up = unpaidPersons.find(u => u.person_no === targetPersonNo);
          if (up) {
            up.shares.push({ source_key, label, amount: totalAmount });
          }
        }
      } else if (includePaid && paidPersons.length > 0) {
        // Also split to paid persons -> becomes pending supplement
        const allPersons = computedPersons;
        let weights = [];
        if (splitMode === 'even') {
          weights = allPersons.map(p => ({ person_no: p.person_no, weight: 1 }));
        } else {
          weights = allPersons.map(p => ({ person_no: p.person_no, weight: Math.max(0, p.base_amount || 0) }));
        }
        const splitResults = splitAmount(totalAmount, weights);
        for (const res of splitResults) {
          const up = unpaidPersons.find(u => u.person_no === res.person_no);
          if (up) {
            up.shares.push({ source_key, label, amount: res.amount });
          } else {
            // Paid person: create/update pending supplement
            normalizedPendingSupplements.push({
              person_no: res.person_no,
              source_key,
              source_type: 'order_item',
              label,
              amount: res.amount
            });
          }
        }
      } else {
        // Only unpaid persons
        if (unpaidPersons.length === 0) return;
        let weights = [];
        if (splitMode === 'even') {
          weights = unpaidPersons.map(p => ({ person_no: p.person_no, weight: 1 }));
        } else {
          weights = unpaidPersons.map(p => ({ person_no: p.person_no, weight: Math.max(0, p.base_amount || 0) }));
        }
        const splitResults = splitAmount(totalAmount, weights);
        for (const res of splitResults) {
          const up = unpaidPersons.find(u => u.person_no === res.person_no);
          if (up) {
            up.shares.push({ source_key, label, amount: res.amount });
          }
        }
      }
    }
  };

  // 2a. Order Addons
  for (const oa of orderAddons || []) {
    const totalAddonAmount = (Number(oa.price) || 0) * (Number(oa.qty) || 1);
    distributeOrderItem({
      source_key: oa.key ? `order_addon:${oa.key}` : `order_addon:${oa.name}`,
      label: oa.name,
      totalAmount: totalAddonAmount,
      splitMode: oa.split?.mode || oa.split_mode || 'proportional',
      targetPersonNo: oa.split?.person_no || oa.target_person_no || oa.person_no,
      scope: 'all',
      addedAfterPayment: Boolean(oa.added_after_payment),
      includePaid: Boolean(oa.include_paid)
    });
  }

  // 2b. Order Promos
  for (const op of orderPromos || []) {
    const allowedPersonNos = Array.isArray(op.person_nos)
      ? op.person_nos.map(Number)
      : null;
    const promoTargetUnpaid = allowedPersonNos
      ? unpaidPersons.filter(up => allowedPersonNos.includes(Number(up.person_no)))
      : unpaidPersons;

    if (Number(op.rule_v) === 2) {
      if (promoTargetUnpaid.length === 0) continue;
      const targetInputs = promoTargetUnpaid.map(up => ({
        person_no: up.person_no,
        entry_amount: up.entry.amount,
        board_amount: up.board.amount,
        base_amount: up.base_amount
      }));
      const promoResult = computePromoDiscount(op, targetInputs);
      if (op.discount_type === 'percentage' || op.discount_type === 'fixed_per_pax') {
        for (const item of promoResult.per_person) {
          if (item.amount > 0) {
            const up = unpaidPersons.find(u => u.person_no === item.person_no);
            if (up) {
              up.promos.push({ code: op.code, name: op.name, amount: -item.amount });
            }
          }
        }
      } else {
        const scope = op.target_scope || 'all';
        const sourceKey = `promo:${op.code}`;
        let frozenAllocatedAbs = 0;
        for (const pp of paidPersons) {
          const prevShare = pp.shares?.find(s => s.source_key === sourceKey);
          if (prevShare && prevShare.amount < 0) {
            frozenAllocatedAbs += Math.abs(prevShare.amount);
          }
        }
        let targetDiscount = promoResult.total;
        if (frozenAllocatedAbs > 0) {
          const rawRuleAmt = op.discount_type === 'free_hours'
            ? Math.max(0, Math.round(Number(op.free_hours_amount) || 0))
            : Math.max(0, Math.round(Number(op.value) || 0));
          const maxCap = op.max_discount_amount != null && Number(op.max_discount_amount) > 0
            ? Math.round(Number(op.max_discount_amount))
            : null;
          const cappedRule = maxCap != null ? Math.min(rawRuleAmt, maxCap) : rawRuleAmt;
          const remainingAllowance = Math.max(0, cappedRule - frozenAllocatedAbs);
          const unpaidScopeSum = targetInputs.reduce((s, p) => {
            const sc = scope === 'seating' ? p.entry_amount : scope === 'equipment' ? p.board_amount : p.base_amount;
            return s + sc;
          }, 0);
          targetDiscount = Math.min(remainingAllowance, unpaidScopeSum);
        }
        if (targetDiscount > 0) {
          distributeOrderItem({
            source_key: sourceKey,
            label: op.name || op.code,
            totalAmount: -(targetDiscount + frozenAllocatedAbs),
            splitMode: op.split?.mode || op.split_mode || 'proportional',
            targetPersonNo: op.split?.person_no || op.target_person_no || op.person_no,
            scope,
            allowedPersonNos
          });
        }
      }
      continue;
    }

    legacyOrderPromo({ op, promoTargetUnpaid, unpaidPersons, allowedPersonNos, distributeOrderItem });
  }

  // 2c. Manual Discount
  if (manualDiscount && manualDiscount.amount) {
    const dAmt = Math.abs(Number(manualDiscount.amount) || 0);
    const reasonText = manualDiscount.reason ? `（${manualDiscount.reason}）` : '';
    distributeOrderItem({
      source_key: 'manual',
      label: `手動折讓${reasonText}`,
      totalAmount: -dAmt,
      splitMode: manualDiscount.split?.mode || manualDiscount.split_mode || 'proportional',
      targetPersonNo: manualDiscount.split?.person_no || manualDiscount.target_person_no || manualDiscount.person_no,
      scope: 'all'
    });
  }

  // 3. Finish per-person due amounts
  for (const p of unpaidPersons) {
    const sharesTotal = p.shares.reduce((s, sh) => s + sh.amount, 0);
    const promosTotal = p.promos.reduce((s, pr) => s + pr.amount, 0);
    const adjustAmount = p.adjust?.amount ? Number(p.adjust.amount) || 0 : 0;
    const rawTotal = p.base_amount + sharesTotal + promosTotal + adjustAmount;
    p.total = Math.max(0, rawTotal);
  }

  // 4. Total Override difference (if applied)
  if (totalOverride && totalOverride.amount != null) {
    const targetOrderTotal = Number(totalOverride.amount) || 0;
    const currentOrderTotal = computedPersons.reduce((s, p) => s + p.total, 0);
    const diff = targetOrderTotal - currentOrderTotal;
    if (diff !== 0 && unpaidPersons.length > 0) {
      const weights = unpaidPersons.map(p => ({ person_no: p.person_no, weight: p.total }));
      const diffSplits = splitAmount(diff, weights);
      for (const ds of diffSplits) {
        const up = unpaidPersons.find(u => u.person_no === ds.person_no);
        if (up) {
          up.shares.push({
            source_key: 'override',
            label: `直接改金額（${totalOverride.reason || '調整'}）`,
            amount: ds.amount
          });
          up.total = Math.max(0, up.total + ds.amount);
        }
      }
    }
  }

  // 4b. Pending supplements per person & Refund info (Round 21 Item 1 + Round 36 Item 3 deduction)
  const paidPendingByPersonSource = new Map();
  for (const pay of validPayments) {
    if (pay.kind !== 'supplement') continue;
    const paidItems = pay.breakdown_json?.pending_items;
    if (!Array.isArray(paidItems)) continue;
    const fallbackPersonNo = Array.isArray(pay.person_nos) && pay.person_nos.length > 0 ? Number(pay.person_nos[0]) : null;
    for (const pi of paidItems) {
      if (!pi || !pi.source_key) continue;
      const pNo = Number(pi.person_no ?? fallbackPersonNo);
      if (!Number.isInteger(pNo)) continue;
      const mapKey = `${pNo}::${pi.source_key}`;
      paidPendingByPersonSource.set(mapKey, (paidPendingByPersonSource.get(mapKey) || 0) + Math.max(0, Number(pi.amount) || 0));
    }
  }

  const activePendingSupplements = [];
  for (const ps of normalizedPendingSupplements) {
    const rawAmt = Math.max(0, Number(ps.amount) || 0);
    if (rawAmt <= 0) continue;
    const mapKey = `${Number(ps.person_no)}::${ps.source_key}`;
    const paidAvail = paidPendingByPersonSource.get(mapKey) || 0;
    const deducted = Math.min(rawAmt, paidAvail);
    if (deducted > 0) {
      paidPendingByPersonSource.set(mapKey, paidAvail - deducted);
    }
    const netAmt = Math.max(0, rawAmt - deducted);
    if (netAmt > 0) {
      activePendingSupplements.push({
        ...ps,
        source_type: ps.source_type || (String(ps.source_key || '').startsWith('board:') ? 'board_addon' : 'order_item'),
        amount: netAmt
      });
    }
  }

  for (const p of computedPersons) {
    const personSupplements = activePendingSupplements.filter(ps => ps.person_no === p.person_no);
    p.pending_items = personSupplements;
    p.pending_supplement = personSupplements.reduce((sum, ps) => sum + ps.amount, 0);

    const refundInfo = calculatePersonRefundInfo(validPayments, p.person_no);
    p.paid_amount = refundInfo.paid_amount;
    p.refunded_amount = refundInfo.refunded_amount;
    p.max_refundable = refundInfo.max_refundable;
    p.pass_refundable = refundInfo.pass_refundable;
  }

  // 5. Aggregate order totals
  let totalEntry = 0;
  let totalBoard = 0;
  let totalAddons = 0;
  let totalDiscounts = 0;
  let regularHoursTotal = 0;
  let unlimitedPaxTotal = 0;

  for (const p of computedPersons) {
    totalEntry += Number(p.entry?.amount) || 0;
    totalBoard += Number(p.board?.amount) || 0;
    totalAddons += (p.addons || []).reduce((s, a) => s + a.subtotal, 0);
    totalDiscounts += (p.promos || []).reduce((s, pr) => s + Math.abs(pr.amount), 0);
    for (const sh of p.shares || []) {
      if (sh.source_key?.startsWith('order_addon:')) totalAddons += sh.amount;
      else if (sh.amount < 0) totalDiscounts += Math.abs(sh.amount);
    }
    if (p.entry.mode === 'unlimited') {
      unlimitedPaxTotal += 1;
    } else {
      regularHoursTotal += p.entry.hours || 0;
    }
  }

  const amountDue = computedPersons.reduce((s, p) => s + p.total, 0);

  // Received amount: sum of valid charge/supplement minus refunds (excluding pass value)
  let amountReceived = 0;
  let hasRefund = false;
  let hasVoid = false;
  let passValueTotal = 0;

  for (const pay of payments || []) {
    if (pay.status === 'valid') {
      if (pay.method === 'pass') {
        passValueTotal += pay.amount || 0;
      } else {
        if (pay.kind === 'charge' || pay.kind === 'supplement') {
          amountReceived += pay.amount || 0;
        } else if (pay.kind === 'refund') {
          amountReceived -= pay.amount || 0;
          hasRefund = true;
        }
      }
    } else if (pay.status === 'voided') {
      hasVoid = true;
    }
  }

  const remainingDue = Math.max(0, amountDue - amountReceived);
  const statusInfo = billingStatus({
    persons: computedPersons,
    payments: validPayments,
    pendingSupplements: activePendingSupplements,
    hasRefund
  });

  return {
    persons: computedPersons,
    summary: {
      regular_hours_total: regularHoursTotal,
      unlimited_pax_total: unlimitedPaxTotal,
      entry_total: totalEntry,
      board_total: totalBoard,
      addons_total: totalAddons,
      discounts_total: totalDiscounts,
      amount_due: amountDue,
      amount_received: amountReceived,
      amount_remaining: remainingDue,
      pass_value_total: passValueTotal
    },
    status: statusInfo,
    pending_supplements: activePendingSupplements
  };
}

/**
 * 訂單結帳狀態判定（Section 4.6）
 * @param {object} params
 * @returns {{ code: string, label: string, pill_style: string, covered: number, total: number, tags: Array<{ code: string, label: string, style: string }> }}
 */
export function billingStatus({
  persons = [],
  payments = [],
  pendingSupplements = [],
  hasRefund = false
}) {
  const activePersons = persons.filter(p => p.status !== 'removed');
  const n = activePersons.length || 1;

  // Persons covered by valid charge or waive
  const coveredSet = new Set();
  let allWaived = true;

  for (const pay of payments || []) {
    if (pay.status === 'valid' && (pay.kind === 'charge' || pay.kind === 'waive')) {
      if (pay.kind !== 'waive') allWaived = false;
      if (!pay.person_nos || pay.person_nos.length === 0) {
        for (const p of activePersons) {
          coveredSet.add(p.person_no);
        }
      } else {
        for (const pNo of pay.person_nos) {
          coveredSet.add(pNo);
        }
      }
    }
  }

  const covered = coveredSet.size;
  let code = 'unpaid';
  let label = '未結帳';
  let pillStyle = 'low'; // honey

  if (covered === 0) {
    code = 'unpaid';
    label = '未結帳';
    pillStyle = 'low';
  } else if (covered < n) {
    code = 'partial';
    label = `已結 ${covered}/${n}`;
    pillStyle = 'low';
  } else {
    // covered === n
    if (allWaived) {
      code = 'waived';
      label = '免收';
      pillStyle = 'full';
    } else {
      code = 'paid';
      label = '已結清';
      pillStyle = 'ok';
    }
  }

  const tags = [];
  if (hasRefund) {
    tags.push({ code: 'refund', label: '有退款', style: 'danger' });
  }

  const pendingAmount = (pendingSupplements || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (pendingAmount > 0) {
    tags.push({ code: 'pending', label: `待補收 NT$${pendingAmount}`, style: 'low' });
  }

  return {
    code,
    label,
    pill_style: pillStyle,
    covered,
    total: n,
    tags
  };
}
