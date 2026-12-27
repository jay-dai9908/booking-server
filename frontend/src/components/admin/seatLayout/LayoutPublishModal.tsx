import type { Dispatch, SetStateAction } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { SeatLayoutPreviewPublishResponseDto } from '../../../api/seatLayouts';
import ConfirmPanel from '../../admin/ConfirmPanel';
import FloorGuideMap from '../../common/FloorGuideMap';
import { buildFloorMap } from '@shared/floorMap.js';
import type { SeatLayoutData } from './seatLayoutTypes';

export interface LayoutPublishModalProps {
  layout: SeatLayoutData | null;
  showPublishConfirm: boolean;
  setShowPublishConfirm: Dispatch<SetStateAction<boolean>>;
  saving: boolean;
  publishDate: string;
  previewPublishData: SeatLayoutPreviewPublishResponseDto | null;
  manualOverrides: Record<string, string[]>;
  setManualOverrides: Dispatch<SetStateAction<Record<string, string[]>>>;
  editingOverrideRef: string | null;
  setEditingOverrideRef: Dispatch<SetStateAction<string | null>>;
  onConfirmPublish: () => void;
  showKioskPreview: boolean;
  setShowKioskPreview: Dispatch<SetStateAction<boolean>>;
}

export default function LayoutPublishModal({
  layout,
  showPublishConfirm,
  setShowPublishConfirm,
  saving,
  publishDate,
  previewPublishData,
  manualOverrides,
  setManualOverrides,
  editingOverrideRef,
  setEditingOverrideRef,
  onConfirmPublish,
  showKioskPreview,
  setShowKioskPreview
}: LayoutPublishModalProps) {
  return (
    <>
      <ConfirmPanel
        isOpen={showPublishConfirm}
        onClose={() => setShowPublishConfirm(false)}
        onConfirm={onConfirmPublish}
        title="發布座位版面生效確認"
        confirmText="發布並套用新座位"
        cancelText="先不要"
        variant="primary"
        loading={saving}
      >
        <div className="space-y-3.5 text-[13px] max-h-[70vh] overflow-y-auto pr-1">
          {previewPublishData && (
            <div className="bg-sg-paper p-3 rounded-2xl border border-sg-line text-[12px] space-y-1.5">
              <div className="text-sg-muted">
                生效日期：<span className="font-bold text-sg-brown">{publishDate}</span>
              </div>
              {(previewPublishData.sessions_capacity_exceeding_seats_count ?? 0) > 0 && (
                <div className="text-amber-800 font-bold bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex items-center gap-1.5" data-testid="publish-capacity-warning">
                  <AlertTriangle className="w-4 h-4 text-amber-700 flex-shrink-0" />
                  <span>
                    {(publishDate ? `${parseInt(publishDate.split('-')[1], 10)}/${parseInt(publishDate.split('-')[2], 10)}` : '')} 起有 {previewPublishData.sessions_capacity_exceeding_seats_count} 個時段的可預約人數比座位多
                  </span>
                </div>
              )}
            </div>
          )}

          {previewPublishData?.category_c && previewPublishData.category_c.length > 0 && (
            <div className="space-y-2">
              <div>
                <div className="font-bold text-sg-ink text-[13px]">需要換座位的在場客人</div>
                <div className="text-[11px] text-sg-muted">發布後請帶客人移到新座位，計時不會中斷</div>
              </div>
              <div className="space-y-1.5">
                {previewPublishData.category_c.map((c) => {
                  const currentTo = (manualOverrides[c.booking_ref] || c.to || []).join('、');
                  const fromStr = (c.from || []).join('、');
                  const isEditing = editingOverrideRef === c.booking_ref;
                  const targetPax = c.pax || 1;

                  return (
                    <div key={c.booking_ref} className="p-2.5 rounded-xl border border-sg-line bg-white space-y-2">
                      <div className="flex items-center justify-between text-[12px]">
                        <div>
                          <span className="font-bold text-sg-ink">{c.name}</span>
                          <span className="text-sg-muted"> · {c.pax} 位：</span>
                          <span className="text-sg-muted">{fromStr}</span>
                          <span className="mx-1 text-sg-brown font-bold">→</span>
                          <span className="font-bold text-sg-brown font-num">{currentTo}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingOverrideRef(isEditing ? null : c.booking_ref)}
                          className="px-2.5 py-0.5 rounded-lg border border-sg-line text-[11px] font-bold text-sg-ink hover:bg-sg-paper transition shadow-2xs"
                        >
                          {isEditing ? '完成' : '改'}
                        </button>
                      </div>

                      {isEditing && (
                        <div className="pt-2 border-t border-sg-line space-y-1.5">
                          <label className="text-[11px] text-sg-muted block">挑選新座位（需選 {c.pax} 個）：</label>
                          <div className="flex flex-wrap gap-1.5">
                            {(layout?.seats || []).filter((s) => s.is_active).map((s) => {
                              const selected = (manualOverrides[c.booking_ref] || c.to || []).includes(s.code);
                              return (
                                <button
                                  key={s.code}
                                  type="button"
                                  onClick={() => {
                                    const currentList = manualOverrides[c.booking_ref] || [...(c.to || [])];
                                    let nextList: string[];
                                    if (currentList.includes(s.code)) {
                                      nextList = currentList.filter((x) => x !== s.code);
                                    } else if (currentList.length >= targetPax) {
                                      nextList = [...currentList.slice(1), s.code];
                                    } else {
                                      nextList = [...currentList, s.code];
                                    }
                                    setManualOverrides((prev) => ({ ...prev, [c.booking_ref]: nextList }));
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition ${
                                    selected ? 'bg-sg-brown text-white border-sg-brown' : 'bg-sg-paper text-sg-ink border-sg-line hover:border-sg-brown'
                                  }`}
                                >
                                  {s.code}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {previewPublishData?.category_b && previewPublishData.category_b.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-sg-ink text-[13px]">會自動改排的預約</div>
              <div className="space-y-1.5">
                {previewPublishData.category_b.map((b) => {
                  const fromStr = (b.from || []).join('、');
                  const toStr = (b.to || []).join('、');
                  const timeStr = b.time ? ` ${b.time}：` : '：';
                  return (
                    <div key={b.booking_ref} className="p-2.5 rounded-xl border border-sg-line bg-white text-[12px]">
                      <span className="font-bold text-sg-ink">{b.name}</span>
                      <span className="text-sg-muted">{timeStr}</span>
                      <span className="text-sg-muted">{fromStr}</span>
                      <span className="mx-1 text-sg-brown font-bold">→</span>
                      <span className="font-bold text-sg-brown font-num">{toStr}</span>
                      {b.note && <span className="ml-1.5 text-[11px] text-sg-muted font-bold">（{b.note}）</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {previewPublishData?.needs_manual && previewPublishData.needs_manual.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-amber-900 text-[13px]">放進等待區、需要手動帶位</div>
              <div className="space-y-1.5">
                {previewPublishData.needs_manual.map((m) => {
                  const fromStr = (m.from || []).join('、');
                  const toStr = (m.to || []).join('、');
                  return (
                    <div key={m.booking_ref} className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-[12px] text-amber-950">
                      <span className="font-bold">{m.name}</span>
                      <span className="text-amber-800"> · {m.pax} 位：</span>
                      <span>{fromStr}</span>
                      <span className="mx-1 font-bold">→</span>
                      <span className="font-bold font-num">{toStr}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </ConfirmPanel>

      {showKioskPreview && layout && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-sg-line p-6 max-w-4xl w-full shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-sg-line pb-3">
              <div>
                <h3 className="font-bold text-[18px] text-sg-ink">地圖預覽（即時草稿）</h3>
                <p className="text-[12px] text-sg-muted">左：報到機 250×370 實際大小；右：顧客手機 320 寬度</p>
              </div>
              <button
                type="button"
                data-testid="close-kiosk-preview-btn"
                onClick={() => setShowKioskPreview(false)}
                className="p-1 hover:bg-sg-paper rounded-full text-sg-muted hover:text-sg-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(() => {
              const liveMap = buildFloorMap(layout);
              const sampleSeat = (layout.seats || []).find((s) => s.is_active !== false)?.code || 'A1-1';
              return (
                <div className="grid md:grid-cols-2 gap-6 items-start justify-items-center">
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-[13px] font-bold text-sg-muted">報到機螢幕預覽 (250×370)</span>
                    <div className="w-[250px] h-[370px] bg-sg-bg rounded-2xl border-4 border-[#17130F] p-2 overflow-hidden flex items-center justify-center">
                      <FloorGuideMap floor={liveMap} seatCodes={[sampleSeat]} style={{ maxHeight: '350px' }} />
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-[13px] font-bold text-sg-muted">手機畫面預覽 (320 寬度)</span>
                    <div className="w-[320px] bg-sg-bg rounded-[28px] border-4 border-[#2A231E] p-3 shadow-lg flex flex-col gap-2">
                      <div className="text-[12px] font-bold text-sg-ink flex justify-between">
                        <span>預約紀錄</span>
                        <span className="text-sg-sage-ink font-mono font-bold">已進場</span>
                      </div>
                      <div className="rounded-xl bg-white/80 p-2.5 border border-sg-sage/40">
                        <div className="text-[11px] text-sg-muted">你的座位</div>
                        <div className="font-bold font-mono text-[20px] text-sg-ink">{sampleSeat}</div>
                      </div>
                      <FloorGuideMap floor={liveMap} seatCodes={[sampleSeat]} />
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}
