import React, { useEffect, useState } from 'react';

const CHECKLIST_ITEMS = [
  '1. 剩餘豆子已依色號倒回「拼豆牆」原本那一格',
  '2. 作品已「連同底板」放在「燙豆區」托盤，旁邊有放座位號碼牌',
  '3. 椅子靠好、垃圾已丟、加租的智能板已留置桌面歸位'
];

function readChecklistState(storageKey) {
  if (!storageKey || typeof sessionStorage === 'undefined') return [false, false, false];
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return [false, false, false];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 3) {
      return parsed.map(Boolean);
    }
  } catch {
    // ignore storage access failure
  }
  return [false, false, false];
}

export default function DepartureChecklist({ bookingRef }) {
  const storageKey = bookingRef ? `sg_dep_chk_${bookingRef}` : '';
  const [checked, setChecked] = useState(() => readChecklistState(storageKey));

  useEffect(() => {
    setChecked(readChecklistState(storageKey));
  }, [storageKey]);

  const toggleIndex = (idx) => {
    setChecked((prev) => {
      const next = prev.map((val, i) => (i === idx ? !val : val));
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

  const doneCount = checked.filter(Boolean).length;
  const allDone = doneCount === CHECKLIST_ITEMS.length;

  return (
    <section aria-label="離場前確認清單" data-testid="departure-checklist" className="min-w-0 max-w-full">
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">離場前 3 件事確認</h2>
        <span className="font-num text-[13px] font-bold text-[#5D2E18]">
          已完成 {doneCount} / {CHECKLIST_ITEMS.length}
        </span>
      </div>

      <div className="divide-y divide-[#DFDDD7]">
        {CHECKLIST_ITEMS.map((label, idx) => {
          const isChecked = checked[idx];
          return (
            <label
              key={label}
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
