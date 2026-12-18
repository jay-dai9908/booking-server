import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { ironText as buildIronText } from '../../../../shared/selfService.js';
import SelfServiceGuideSheet from './sheets/SelfServiceGuideSheet';

export default function SelfServiceInfoCard({
  title = '這天是半自助時段',
  ironText = null,
  ironMode = 'today',
  ironDate = null,
  date = null,
  earlyMinutes = 30,
  deadlineHour = 12,
  showPaymentLine = true,
  defaultExpanded = false,
  className = '',
}) {
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [guideOpen, setGuideOpen] = useState(false);

  const resolvedIronText =
    ironText || buildIronText({ iron_mode: ironMode, iron_date: ironDate, date });
  const resolvedEarlyMinutes = earlyMinutes ?? 30;
  const resolvedDeadlineHour = deadlineHour ?? 12;
  const deadlineStr = `${String(resolvedDeadlineHour).padStart(2, '0')}:00`;

  const compactSummary = [
    '僅限已會拼豆',
    `最早提前 ${resolvedEarlyMinutes} 分鐘進場`,
    resolvedIronText,
    ...(showPaymentLine ? [`前一日 ${deadlineStr} 前付款`] : [])
  ].join(' · ');

  return (
    <>
      <div
        data-testid="self-service-info-card"
        className={`rounded-[16px] border border-sg-honey bg-sg-honey-soft px-3.5 py-3 text-sg-ink grid gap-2 min-w-0 ${className}`}
      >
        <div className="grid gap-1 min-w-0">
          <div className="text-[14.5px] font-bold text-sg-ink leading-snug">{title}</div>
          <p className="m-0 text-[12.5px] leading-[1.45] text-[#524D48] break-words">
            {compactSummary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="self-info-toggle-btn"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-[10px] border border-[#C9963B] bg-white hover:bg-[#FDF4E0] px-2.5 py-1.5 min-h-[34px] text-[12.5px] font-bold text-[#6B3F09] transition active:scale-[0.98]"
          >
            <span>{expanded ? '收合規則' : '展開規則'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          <button
            type="button"
            data-testid="self-info-open-guide-btn"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#7D4226] hover:bg-[#5D2E18] px-3 py-1.5 min-h-[34px] text-[12.5px] font-bold text-white transition active:scale-[0.98]"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>查看圖文進店指南</span>
          </button>
        </div>

        {expanded && (
          <ul
            data-testid="self-info-rules-list"
            className="m-0 pt-2 border-t border-[#E6C98C] grid gap-1.5 text-[13.5px] leading-[1.5]"
          >
            <li className="grid grid-cols-[3.6em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">對象</b>
              <span className="min-w-0 break-words">僅限已經會玩拼豆的朋友</span>
            </li>
            <li className="grid grid-cols-[3.6em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">教學</b>
              <span className="min-w-0 break-words">當天部分時段沒有店員，無法現場教學</span>
            </li>
            <li className="grid grid-cols-[3.6em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">燙豆區</b>
              <span className="min-w-0 break-words">
                {resolvedIronText}。作品完成後請連同底板放至燙豆區托盤，旁邊放上座位號碼牌
              </span>
            </li>
            <li className="grid grid-cols-[3.6em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">進場</b>
              <span className="min-w-0 break-words">
                當天在「我的預約」打開進場 QR，或輸入預約人手機號碼，在門口報到機報到；最早可提前 {resolvedEarlyMinutes} 分鐘進場
              </span>
            </li>
            {showPaymentLine && (
              <li className="grid grid-cols-[3.6em_minmax(0,1fr)] gap-2">
                <b className="text-sg-honey-ink font-bold">付款</b>
                <span className="min-w-0 break-words">
                  需在前一日 {deadlineStr} 前完成付款，可用匯款或計次不限時卡
                </span>
              </li>
            )}
          </ul>
        )}
      </div>

      <SelfServiceGuideSheet
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        ironText={resolvedIronText}
        ironMode={ironMode}
        ironDate={ironDate}
        date={date}
        earlyMinutes={resolvedEarlyMinutes}
        deadlineHour={resolvedDeadlineHour}
        showPaymentLine={showPaymentLine}
      />
    </>
  );
}
