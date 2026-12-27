import { AlertCircle, Check } from 'lucide-react';
import type { AllocatePreviewResponseDto } from '../../../api/seatLayouts';
import type { LayoutRules, SeatLayoutData, SeatLayoutZone } from './seatLayoutTypes';

export interface LayoutAllocationPreviewCardProps {
  layout: SeatLayoutData;
  zoneOrderList: SeatLayoutZone[];
  layoutRules: LayoutRules;
  testPax: number;
  setTestPax: (pax: number) => void;
  testResult: AllocatePreviewResponseDto | null;
  testing: boolean;
  onTestAllocation: (
    paxToTest?: number,
    rulesToTest?: LayoutRules,
    zonesToTest?: SeatLayoutZone[]
  ) => void;
}

export default function LayoutAllocationPreviewCard({
  layout,
  zoneOrderList,
  layoutRules,
  testPax,
  setTestPax,
  testResult,
  testing,
  onTestAllocation
}: LayoutAllocationPreviewCardProps) {
  const allocatedSeats = testResult?.seats || testResult?.allocatedSeats || [];

  return (
    <div className="space-y-4 pt-2 border-t border-sg-line">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-sg-ink flex items-center gap-2">
          <span>預覽：下一組 [{testPax}] 位會排到哪</span>
        </h3>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="pax-minus-btn"
            disabled={testPax <= 1}
            onClick={() => {
              const p = Math.max(1, testPax - 1);
              setTestPax(p);
              onTestAllocation(p, layoutRules, zoneOrderList);
            }}
            className="w-8 h-8 rounded-xl border border-sg-line bg-white font-bold flex items-center justify-center hover:bg-sg-paper disabled:opacity-40 text-sg-ink transition"
          >
            -
          </button>
          <input
            type="number"
            min="1"
            max="12"
            data-testid="preview-pax-input"
            value={testPax}
            onChange={(e) => {
              const p = Math.max(1, Math.min(12, Number(e.target.value) || 1));
              setTestPax(p);
              onTestAllocation(p, layoutRules, zoneOrderList);
            }}
            className="w-12 text-center font-bold text-[15px] font-num text-sg-ink bg-white border border-sg-line rounded-xl py-1"
          />
          <button
            type="button"
            data-testid="pax-plus-btn"
            disabled={testPax >= 12}
            onClick={() => {
              const p = Math.min(12, testPax + 1);
              setTestPax(p);
              onTestAllocation(p, layoutRules, zoneOrderList);
            }}
            className="w-8 h-8 rounded-xl border border-sg-line bg-white font-bold flex items-center justify-center hover:bg-sg-paper disabled:opacity-40 text-sg-ink transition"
          >
            +
          </button>
          <span className="text-[13px] text-sg-muted">位</span>
          <button
            type="button"
            data-testid="run-preview-alloc-btn"
            onClick={() => onTestAllocation(testPax, layoutRules, zoneOrderList)}
            className="ml-2 px-3 py-1 rounded-xl bg-sg-brown text-white text-[12px] font-bold hover:bg-sg-brown-dark transition shadow-xs"
          >
            試算
          </button>
        </div>
      </div>

      <div data-testid="preview-alloc-result" className="p-4 rounded-2xl bg-sg-paper border border-sg-line space-y-4">
        {testing ? (
          <div className="py-8 text-center text-sg-muted text-[13px]">試算中...</div>
        ) : (
          <div className="space-y-4">
            {zoneOrderList.map((zone) => {
              const zTables = (layout.tables || []).filter((t) => t.zone_id === zone.id);
              const zStandaloneSeats = (layout.seats || []).filter((s) => s.zone_id === zone.id && s.table_id == null);
              if (zTables.length === 0 && zStandaloneSeats.length === 0) return null;

              return (
                <div key={String(zone.id)} className="space-y-2">
                  <div className="text-[12px] font-bold text-sg-muted">{zone.name}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {zTables.map((t) => {
                      const tSeats = (layout.seats || []).filter((s) => s.table_id === t.id);
                      return (
                        <div key={t.id} className="p-3 bg-white rounded-xl border border-sg-line shadow-2xs space-y-2">
                          <div className="text-[13px] font-bold text-sg-ink flex items-center justify-between">
                            <span>{t.label}</span>
                            <span className="text-[11px] text-sg-muted font-normal">{tSeats.length} 人桌</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {tSeats.map((s) => {
                              const isAllocated = allocatedSeats.includes(s.code);
                              const isOccupied = !isAllocated && (testResult?.occupancy?.[s.code] || false);
                              return (
                                <div
                                  key={s.code}
                                  data-testid={`preview-seat-${s.code}`}
                                  className={`px-2 py-1 rounded-lg text-center text-[12px] font-bold transition flex items-center justify-center gap-1 ${
                                    isAllocated
                                      ? 'bg-sg-sage text-white ring-2 ring-sg-sage/40 shadow-xs'
                                      : isOccupied
                                      ? 'bg-sg-paper text-sg-muted border border-sg-line line-through'
                                      : 'bg-white text-sg-ink border border-sg-line'
                                  }`}
                                >
                                  {isAllocated ? `★ 建議 ${s.code}` : isOccupied ? `已佔用 ${s.code}` : s.code}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {zStandaloneSeats.length > 0 && (
                      <div className="p-3 bg-white rounded-xl border border-sg-line shadow-2xs space-y-2">
                        <div className="text-[13px] font-bold text-sg-ink">單獨座位</div>
                        <div className="flex flex-wrap gap-1.5">
                          {zStandaloneSeats.map((s) => {
                            const isAllocated = allocatedSeats.includes(s.code);
                            const isOccupied = !isAllocated && (testResult?.occupancy?.[s.code] || false);
                            return (
                              <div
                                key={s.code}
                                className={`px-2 py-1 rounded-lg text-center text-[12px] font-bold transition ${
                                  isAllocated
                                    ? 'bg-sg-sage text-white ring-2 ring-sg-sage/40 shadow-xs'
                                    : isOccupied
                                    ? 'bg-sg-paper text-sg-muted border border-sg-line line-through'
                                    : 'bg-white text-sg-ink border border-sg-line'
                                }`}
                              >
                                {isAllocated ? `★ 建議 ${s.code}` : isOccupied ? `已佔用 ${s.code}` : s.code}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {testResult && (
              <div className="pt-2 border-t border-sg-line space-y-1">
                {testResult.reason ? (
                  <div className="text-[13px] font-bold text-sg-ink flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-sg-sage" />
                    <span>建議原因：{testResult.reason}</span>
                  </div>
                ) : allocatedSeats.length === 0 ? (
                  <div className="text-[13px] font-bold text-sg-danger flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" /> 無法排位（無符合人數之連續或相鄰空位）
                  </div>
                ) : null}
                <div className="text-[12px] text-sg-muted">
                  排位得分：<span className="font-bold text-sg-ink font-num">{testResult.score ?? 0}</span>
                </div>
              </div>
            )}

            <div className="text-[12px] text-sg-muted">
              試算的是「現在」這個時段，實際排位時會檢查整段預約時間都有空。
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
