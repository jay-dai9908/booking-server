import type { CSSProperties, Dispatch, SetStateAction } from 'react';
import { ChevronDown, ChevronUp, QrCode } from 'lucide-react';
import type { HistoryPassDto } from '../../../api/history';
import Button from '../Button';
import Pill from '../Pill';
import { Card } from '../Card';
import EmptyState from '../EmptyState';
import { BeadLoader } from '../Bead';
import StoreContactCard from '../StoreContactCard';
import { formatDateTime, formatBookingRef } from '../../../utils/customer/format';
import {
  buildPassDetailsText,
  resolvePassDisplayStatus,
  resolvePassPill,
  type ActiveBarcodeData
} from './historyFormatters';

type BeadCssStyle = CSSProperties & Record<'--sg-bead-size' | '--sg-bead-bw' | '--sg-bead-color', string>;

export interface PassHistoryListProps {
  loadingPasses: boolean;
  passes: HistoryPassDto[];
  serverNow: Date;
  globalSettings?: Record<string, unknown> | null;
  expandedPassUsage: Record<number, boolean>;
  setExpandedPassUsage: Dispatch<SetStateAction<Record<number, boolean>>>;
  setActiveBarcodeData: (v: ActiveBarcodeData | null) => void;
}

export default function PassHistoryList({
  loadingPasses,
  passes,
  serverNow,
  globalSettings,
  expandedPassUsage,
  setExpandedPassUsage,
  setActiveBarcodeData
}: PassHistoryListProps) {
  return (
    <div className="grid gap-3">
      {loadingPasses ? (
        <div className="py-12 flex justify-center">
          <BeadLoader />
        </div>
      ) : passes.length === 0 ? (
        <>
          <EmptyState
            title="還沒有卡券"
            description="購買套裝或參加活動送的卡券會出現在這裡"
          />
          <StoreContactCard
            title="怎麼購買卡券"
            message="計次卡與套裝卡券採門市購買或官方 LINE 開通，歡迎到店詢問或傳 LINE 聯絡我們"
            globalSettings={globalSettings}
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {passes.map((p) => {
              const displayStatus = resolvePassDisplayStatus(p);
              const isUsable = displayStatus === 'usable';
              const isPunchCard = p.pass_type === 'PUNCH_CARD';
              const totalQuota = p.total_quota || 0;
              const remainingQuota = p.remaining_quota || 0;
              const { pillVariant, pillText } = resolvePassPill(p, displayStatus, serverNow);
              const detailsText = buildPassDetailsText(p);
              const usageList = Array.isArray(p.usage) ? p.usage : [];
              const isUsageExpanded = Boolean(expandedPassUsage[p.id]);

              return (
                <Card
                  key={p.id}
                  gap={8}
                  data-testid={`pass-card-${p.id}`}
                  className={!isUsable ? 'gap-1 opacity-75' : ''}
                >
                  <div className="flex justify-between items-center">
                    <b className="text-[15px] text-sg-ink">{p.plan_name_snapshot || p.name || '卡券'}</b>
                    <Pill variant={pillVariant}>{pillText}</Pill>
                  </div>

                  {isPunchCard && totalQuota <= 20 && totalQuota > 0 && (
                    <div className="flex items-center gap-[6px] my-1 flex-wrap">
                      {Array.from({ length: totalQuota }).map((_, i) => {
                        const beadStyle: BeadCssStyle = {
                          '--sg-bead-size': '18px',
                          '--sg-bead-bw': '5px',
                          '--sg-bead-color': i < remainingQuota ? '#8B5B43' : '#E6DDD2'
                        };
                        return (
                          <span
                            key={i}
                            className={`sg-bead ${i < remainingQuota ? '' : 'sg-bead-empty'}`}
                            style={beadStyle}
                          />
                        );
                      })}
                      <span className="sg-small ml-[6px]">
                        剩 <b className="font-num text-[15px] text-sg-ink">{remainingQuota}</b> / {totalQuota} 次
                      </span>
                    </div>
                  )}

                  {isPunchCard && totalQuota > 20 && (
                    <div className="sg-small">
                      剩 <b className="font-num text-[15px] text-sg-ink">{remainingQuota}</b> / {totalQuota} 次
                    </div>
                  )}

                  <div className="sg-small">{detailsText}</div>

                  {isUsable && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setActiveBarcodeData({
                          ref: p.pass_code,
                          isPass: true,
                          passCode: p.pass_code,
                          passName: p.plan_name_snapshot || '卡券'
                        })
                      }
                      className="w-full mt-1"
                    >
                      <QrCode className="w-4 h-4 mr-1" />
                      出示卡券條碼
                    </Button>
                  )}

                  {usageList.length > 0 && (
                    <div className="pt-1 border-t border-sg-line/60">
                      <button
                        type="button"
                        data-testid={`pass-usage-toggle-${p.id}`}
                        onClick={() =>
                          setExpandedPassUsage((prev) => ({
                            ...prev,
                            [p.id]: !prev[p.id]
                          }))
                        }
                        className="w-full flex items-center justify-between text-[12.5px] font-bold text-sg-brown py-1"
                      >
                        <span>使用紀錄（{usageList.length}）</span>
                        {isUsageExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      {isUsageExpanded && (
                        <div data-testid={`pass-usage-list-${p.id}`} className="grid gap-1.5 pt-1 text-[12px]">
                          {usageList.map((u, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2 text-sg-ink">
                              <span>
                                <span className={u.type === 'restore' ? 'font-bold text-sg-sage-ink' : 'font-bold'}>
                                  {u.type === 'restore' ? `退回 ${u.units} 次` : `扣 ${u.units} 次`}
                                </span>
                                {u.booking_ref ? ` · ${formatBookingRef(u.booking_ref)}` : ''}
                              </span>
                              <span className="font-num text-sg-muted shrink-0">
                                {u.at ? formatDateTime(u.at, 'MM/dd HH:mm') : (u.use_date || '')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
          <StoreContactCard
            title="怎麼購買卡券"
            message="計次卡與套裝卡券採門市購買或官方 LINE 開通，歡迎到店詢問或傳 LINE 聯絡我們"
            globalSettings={globalSettings}
          />
        </>
      )}
    </div>
  );
}
