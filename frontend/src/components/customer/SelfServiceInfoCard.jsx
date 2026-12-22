import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { resolveSelfServiceRuleTexts } from '../../../../shared/selfService.js';
import SelfServiceGuideSheet from './sheets/SelfServiceGuideSheet';

export default function SelfServiceInfoCard({
  title = '這天是半自助時段',
  useCustomTitle = true,
  ruleConfig = null,
  cashOpen = false,
  ironText = null,
  ironMode = 'today',
  ironDate = null,
  ironTime = null,
  date = null,
  earlyMinutes = 30,
  deadlineHour = 12,
  showPaymentLine = true,
  extraItems = [],
  defaultExpanded = false,
  className = '',
}) {
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [guideOpen, setGuideOpen] = useState(false);

  const resolved = resolveSelfServiceRuleTexts({
    ruleConfig,
    title,
    useCustomTitle,
    ironText,
    ironMode,
    ironDate,
    ironTime,
    date,
    earlyMinutes,
    deadlineHour,
    cashOpen,
    showPaymentLine
  });

  const validExtraItems = Array.isArray(extraItems)
    ? extraItems.filter((item) => item && typeof item.label === 'string' && item.label.trim() && typeof item.text === 'string' && item.text.trim())
    : [];

  return (
    <>
      <div
        data-testid="self-service-info-card"
        className={`rounded-[16px] border border-sg-honey bg-sg-honey-soft px-3.5 py-3 text-sg-ink grid gap-2 min-w-0 ${className}`}
      >
        <div className="grid gap-1 min-w-0">
          <div className="text-[14.5px] font-bold text-sg-ink leading-snug">{resolved.title}</div>
          <p className="m-0 text-[12.5px] leading-[1.45] text-[#524D48] break-words">
            {resolved.summaryText}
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
            <li className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">對象</b>
              <span className="min-w-0 break-words">{resolved.audienceText}</span>
            </li>
            <li className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">教學</b>
              <span className="min-w-0 break-words">{resolved.teachingText}</span>
            </li>
            <li className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">燙豆區</b>
              <span className="min-w-0 break-words">{resolved.ironRuleText}</span>
            </li>
            <li className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
              <b className="text-sg-honey-ink font-bold">進場</b>
              <span className="min-w-0 break-words">{resolved.entryRuleText}</span>
            </li>
            {showPaymentLine && (
              <li className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
                <b className="text-sg-honey-ink font-bold">付款</b>
                <span className="min-w-0 break-words">{resolved.paymentRuleText}</span>
              </li>
            )}
            {validExtraItems.map((item, idx) => (
              <li key={`extra-${idx}-${item.label}`} className="grid grid-cols-[4.2em_minmax(0,1fr)] gap-2">
                <b className="text-sg-honey-ink font-bold">{item.label}</b>
                <span className="min-w-0 break-words">{item.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <SelfServiceGuideSheet
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        ironText={resolved.resolvedIronText}
        ironMode={ironMode}
        ironDate={ironDate}
        ironTime={ironTime}
        date={date}
        earlyMinutes={resolved.resolvedEarlyMinutes}
        deadlineHour={resolved.resolvedDeadlineHour}
        showPaymentLine={showPaymentLine}
        cashOpen={cashOpen}
        ruleConfig={ruleConfig}
      />
    </>
  );
}
