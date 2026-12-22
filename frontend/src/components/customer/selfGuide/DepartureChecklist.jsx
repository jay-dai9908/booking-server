import React, { useEffect, useState } from 'react';
import { DEFAULT_DEPARTURE_CHECKLIST } from '../../../utils/customer/selfGuideDefaults';

function resolveChecklistItems(items) {
  if (!Array.isArray(items)) return [...DEFAULT_DEPARTURE_CHECKLIST];
  const cleaned = items
    .filter((item) => typeof item === 'string' && item.trim())
    .map((item) => item.trim())
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : [...DEFAULT_DEPARTURE_CHECKLIST];
}

function readChecklistState(storageKey, count) {
  const fallback = Array.from({ length: count }, () => false);
  if (!storageKey || typeof sessionStorage === 'undefined') return fallback;
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from({ length: count }, (_, idx) => Boolean(parsed[idx]));
    }
  } catch {
    // ignore storage access failure
  }
  return fallback;
}

export default function DepartureChecklist({ bookingRef, items = null }) {
  const resolvedItems = resolveChecklistItems(items);
  const itemCount = resolvedItems.length;
  const storageKey = bookingRef ? `sg_dep_chk_${bookingRef}` : '';
  const [checked, setChecked] = useState(() => readChecklistState(storageKey, itemCount));

  useEffect(() => {
    setChecked(readChecklistState(storageKey, itemCount));
  }, [storageKey, itemCount]);

  const toggleIndex = (idx) => {
    setChecked((prev) => {
      const normalizedPrev = Array.from({ length: itemCount }, (_, i) => Boolean(prev[i]));
      const next = normalizedPrev.map((val, i) => (i === idx ? !val : val));
      if (storageKey && typeof sessionStorage !== 'undefined') {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore storage quota/privacy errors
        }
      }
      return next;
    });
  };

  const doneCount = checked.slice(0, itemCount).filter(Boolean).length;
  const allDone = itemCount > 0 && doneCount === itemCount;

  return (
    <section aria-label="離場前確認清單" data-testid="departure-checklist" className="min-w-0 max-w-full">
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">離場前 {itemCount} 件事確認</h2>
        <span className="font-num text-[13px] font-bold text-[#5D2E18]">
          已完成 {doneCount} / {itemCount}
        </span>
      </div>

      <div className="divide-y divide-[#DFDDD7]">
        {resolvedItems.map((label, idx) => {
          const isChecked = Boolean(checked[idx]);
          return (
            <label
              key={`dep-${idx}-${itemCount}`}
              className={`flex items-start gap-2.5 py-2.5 px-1 text-[13.5px] cursor-pointer select-none transition-colors ${
                isChecked ? 'text-[#1C4223] font-bold' : 'text-[#1C1A18]'
              }`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggleIndex(idx)}
                data-testid={`departure-check-${idx + 1}`}
                className="w-[18px] h-[18px] mt-0.5 accent-[#1C4223] shrink-0"
              />
              <span className="leading-snug">{label}</span>
            </label>
          );
        })}
      </div>

      {allDone && (
        <div
          data-testid="departure-done-banner"
          className="mt-2.5 rounded-[10px] border border-[#8FB295] bg-[#EAF2EC] px-3 py-2.5 text-center text-[13px] font-bold text-[#1C4223]"
        >
          收尾完成，直接按門內開門鈕即可離場（免再掃碼）
        </div>
      )}
    </section>
  );
}
