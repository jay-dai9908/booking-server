// shared/boardPricing.js
// 智能板買送計費（支援半小時格、多層階梯、擇優計價）
// 第 37 輪定案（提前歸還智能板）：
// 1. 經歸還端點結束的板子段（bill_until_return = true）一律照實際歸還時間 end_at 計費。
// 2. 時數使用與換板同一套 10/30 取整（扣掉暫停後的有效分鐘，每滿 30 分算半小時，餘數超過 graceMinutes 再加半小時）。
// 3. 之後照常套用買送優惠與每日封頂；入場費（提早離場預設照預約收）不受影響。
import { blocksBy1030 } from './time.js';

/**
 * 計算智能板應計費時數（支援 0.5 小時步進）
 * @param {number} rentalHours
 * @param {object|boolean} discountConfig
 * @param {number|string} [legacyBuyHours]
 * @param {number|string} [legacyFreeHours]
 * @param {boolean} [legacyStackable=true]
 * @returns {number} 應收時數
 */
export function chargeableHours(
  rentalHours,
  discountConfig,
  legacyBuyHours,
  legacyFreeHours,
  legacyStackable = true
) {
  const hours = Number(rentalHours) || 0;
  if (hours <= 0) return 0;

  // 轉換成半小時格 (blocks of 0.5h)
  const blocks = Math.round(hours * 2);
  if (blocks <= 0) return 0;

  let t1Enabled = false;
  let t1Buy = 3;
  let t1Free = 1;
  let t2Enabled = false;
  let t2Buy = 8;
  let t2Free = 4;

  if (typeof discountConfig === 'object' && discountConfig !== null) {
    t1Enabled = discountConfig.enabled !== false;
    t1Buy = Math.max(1, parseInt(discountConfig.buy_hours, 10) || 3);
    t1Free = Math.max(1, parseInt(discountConfig.free_hours, 10) || 1);
    t2Enabled = discountConfig.tier2_enabled === true;
    t2Buy = Math.max(1, parseInt(discountConfig.tier2_buy_hours, 10) || 8);
    t2Free = Math.max(1, parseInt(discountConfig.tier2_free_hours, 10) || 4);
  } else {
    t1Enabled = discountConfig !== false;
    t1Buy = Math.max(1, parseInt(/** @type {string} */ (/** @type {unknown} */ (legacyBuyHours)), 10) || 3);
    t1Free = Math.max(1, parseInt(/** @type {string} */ (/** @type {unknown} */ (legacyFreeHours)), 10) || 1);
  }

  if (!t1Enabled && !t2Enabled) {
    return hours;
  }

  const isStackable = typeof discountConfig === 'object' && discountConfig !== null
    ? discountConfig.stackable !== false
    : legacyStackable !== false;

  // 轉換成半小時單位
  const b1Buy = t1Buy * 2;
  const b1Free = t1Free * 2;
  const b2Buy = t2Buy * 2;
  const b2Free = t2Free * 2;

  if (!isStackable) {
    let best = blocks;
    if (t1Enabled) {
      if (blocks >= b1Buy && blocks < b1Buy + b1Free) {
        best = Math.min(best, b1Buy);
      } else if (blocks >= b1Buy + b1Free) {
        best = Math.min(best, blocks - b1Free);
      }
    }
    if (t2Enabled) {
      if (blocks >= b2Buy && blocks < b2Buy + b2Free) {
        best = Math.min(best, b2Buy);
      } else if (blocks >= b2Buy + b2Free) {
        best = Math.min(best, blocks - b2Free);
      }
    }
    return Math.max(0, best) / 2;
  }

  // 動態規劃表：cost[b] = 涵蓋 b 個半小時格的最少計費格數
  const maxB = Math.max(blocks, 48); // 至少 24 小時 = 48 格
  const cost = new Array(maxB + 1).fill(0);

  for (let b = 1; b <= maxB; b++) {
    cost[b] = cost[b - 1] + 1;

    if (t1Enabled) {
      const cycle1 = b1Buy + b1Free;
      const prev1 = Math.max(0, b - cycle1);
      cost[b] = Math.min(cost[b], cost[prev1] + b1Buy);
      if (b <= cycle1 && b >= b1Buy) {
        cost[b] = Math.min(cost[b], b1Buy);
      }
    }

    if (t2Enabled) {
      const cycle2 = b2Buy + b2Free;
      const prev2 = Math.max(0, b - cycle2);
      cost[b] = Math.min(cost[b], cost[prev2] + b2Buy);
      if (b <= cycle2 && b >= b2Buy) {
        cost[b] = Math.min(cost[b], b2Buy);
      }
    }
  }

  for (let b = maxB - 1; b >= 1; b--) {
    cost[b] = Math.min(cost[b], cost[b + 1]);
  }

  return cost[blocks] / 2;
}

function toMs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const ms = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function calcPausedMinutesInRange(rangeStartMs, rangeEndMs, pauses = [], nowMs = Date.now()) {
  if (!Array.isArray(pauses) || pauses.length === 0 || rangeEndMs <= rangeStartMs) return 0;
  const intervals = [];
  for (const p of pauses) {
    const ps = toMs(p?.started_at);
    const pe = toMs(p?.ended_at) ?? nowMs;
    if (ps == null || pe == null) continue;
    const os = Math.max(rangeStartMs, ps);
    const oe = Math.min(rangeEndMs, pe);
    if (oe > os) intervals.push([os, oe]);
  }
  if (intervals.length === 0) return 0;
  intervals.sort((a, b) => a[0] - b[0]);
  let totalMs = 0;
  let [curS, curE] = intervals[0];
  for (let i = 1; i < intervals.length; i++) {
    const [ns, ne] = intervals[i];
    if (ns <= curE) {
      curE = Math.max(curE, ne);
    } else {
      totalMs += curE - curS;
      curS = ns;
      curE = ne;
    }
  }
  totalMs += curE - curS;
  return Math.round(totalMs / 60000);
}

/**
 * 計算同一台板子（含分段換板）的金額（方案 B）
 * 每一段若有起訖時間，會先扣除與暫停重疊的分鐘數，再套用半小時取整規則。
 * @param {{ segments: Array<{ hours?: number, rate: number, name?: string, start_at?: unknown, end_at?: unknown, effective_start_at?: unknown, effective_end_at?: unknown, planned_end_at?: unknown, ended_reason?: string, bill_until_return?: boolean, pauses?: unknown[] }>, pauses?: Array<{ started_at: unknown, ended_at?: unknown }>, discountConfig: Record<string, unknown> | boolean | null | undefined, now?: unknown, dailyCap?: number|string|null, graceMinutes?: number }} params
 * @returns {{ H: number, gross: number, chargeable: number, free: number, cheapest: number, discount: number, total: number, capped: boolean, pausedMinutes: number, effectiveMinutes: number }}
 */
export function calculateBoardTotal({ segments = [], pauses = [], discountConfig, now = Date.now(), dailyCap = null, graceMinutes = 10 }) {
  const nowMs = toMs(now) ?? Date.now();
  const parsedGrace = Number(graceMinutes);
  const grace = Number.isFinite(parsedGrace) ? parsedGrace : 10;
  let totalPausedMinutes = 0;
  let totalEffectiveMinutes = 0;

  const normalizedSegments = segments.map((s) => {
    if (s?.ended_reason === 'person_removed') {
      return { ...s, _hours: 0 };
    }
    const sStart = toMs(s?.effective_start_at ?? s?.start_at);
    const sEnd = toMs(s?.effective_end_at ?? s?.end_at ?? s?.planned_end_at);
    const combinedPauses = [
      ...(Array.isArray(pauses) ? pauses : []),
      ...(Array.isArray(s?.pauses) ? s.pauses : [])
    ];

    if (sStart != null && sEnd != null && sEnd >= sStart) {
      const rawMinutes = Math.max(0, Math.round((sEnd - sStart) / 60000));
      const pMins = Math.min(rawMinutes, calcPausedMinutesInRange(sStart, sEnd, combinedPauses, nowMs));
      const effMinutes = Math.max(0, rawMinutes - pMins);
      totalPausedMinutes += pMins;
      totalEffectiveMinutes += effMinutes;
      let hrs;
      if (s?.bill_until_return) {
        hrs = blocksBy1030(effMinutes, { grace, block: 30 }) * 0.5;
      } else {
        hrs = (pMins > 0 || s?.hours == null)
          ? Math.round((effMinutes / 60) * 2) / 2
          : (Number(s.hours) || 0);
      }
      return { ...s, _hours: hrs };
    }

    const hrs = Number(s?.hours) || 0;
    totalEffectiveMinutes += Math.round(hrs * 60);
    return { ...s, _hours: hrs };
  });

  const H = normalizedSegments.reduce((sum, s) => sum + s._hours, 0);
  const gross = normalizedSegments.reduce((sum, s) => sum + Math.round(s._hours * (Number(s.rate) || 0)), 0);
  const chargeable = chargeableHours(H, discountConfig);
  const free = Math.max(0, H - chargeable);
  const activeSegs = normalizedSegments.filter(s => s._hours > 0);
  const cheapest = activeSegs.length > 0
    ? Math.min(...activeSegs.map(s => Number(s.rate) || 0))
    : 0;
  const discount = Math.round(free * cheapest);
  const rawTotal = Math.max(0, gross - discount);
  const capNum = (dailyCap !== null && dailyCap !== undefined && dailyCap !== '') ? Number(dailyCap) : NaN;
  const hasValidCap = Number.isFinite(capNum) && capNum > 0;
  const capped = hasValidCap && rawTotal > capNum;
  const total = capped ? capNum : rawTotal;

  return {
    H,
    gross,
    chargeable,
    free,
    cheapest,
    discount,
    total,
    capped,
    pausedMinutes: totalPausedMinutes,
    effectiveMinutes: totalEffectiveMinutes
  };
}
