import { AlertTriangle } from 'lucide-react';
import ResponsivePanel from '../ResponsivePanel';
import ConfirmPanel from '../ConfirmPanel';
import Button from '../../customer/Button';
import { swapBoundaryOptions, formatTimeHHmm } from '@shared/time.js';
import { isSeatOccupied } from '../../../utils/admin/floorSelectors';
import { FLOOR_OFFLINE_MSG } from '../../../contexts/FloorOfflineContext';
import type { FloorBoardUsage, FloorLiveBooking, FloorLiveResponse, FloorSeat } from '@shared/types/floor.js';
import type {
  AddBoardModalTargetState,
  BoardPreviewState,
  BoardSwapTargetState,
  OverCapacityTargetState
} from './seatingTypes';
import { getBookingHourSlots } from './seatingTypes';

export interface SeatingBoardModalsProps {
  floorOffline: boolean;
  floorData: FloorLiveResponse | null;
  getServerNow: () => Date;
  boardUsage: FloorBoardUsage[];
  activeSeats: FloorSeat[];
  seatStatesMap: Record<string, unknown>;
  boardSwapTarget: BoardSwapTargetState | null;
  onCloseBoardSwap: () => void;
  selectedSwapSize: string | null;
  onSelectSwapSize: (eqId: string) => void;
  selectedBoundary: number | null;
  onSelectBoundary: (boundary: number) => void;
  swapSubmitting: boolean;
  swapError: string | null;
  boardPreview: BoardPreviewState;
  onConfirmSwap: (unitGroup: string, activeBoundary: number) => void;
  showAddPersonModalTarget: FloorLiveBooking | null;
  onCloseAddPersonModal: () => void;
  selectedAddPersonSeat: string | null;
  onSelectAddPersonSeat: (code: string) => void;
  addPersonSubmitting: boolean;
  onAddPersonSubmit: (force: boolean) => void;
  overCapacityTarget: OverCapacityTargetState | null;
  onCloseOverCapacity: () => void;
  addBoardModalTarget: AddBoardModalTargetState | null;
  onCloseAddBoardModal: () => void;
  selectedAddBoardEqId: string;
  onSelectAddBoardEqId: (id: string) => void;
  addBoardFromTime: string;
  onChangeAddBoardFromTime: (val: string) => void;
  addBoardToTime: string;
  onChangeAddBoardToTime: (val: string) => void;
  addBoardSubmitting: boolean;
  addBoardError: string | null;
  onAddBoardSubmit: () => void;
}

export function SeatingBoardModals(props: SeatingBoardModalsProps) {
  const renderBoardSwapModal = () => {
    if (!props.boardSwapTarget) return null;
    const b = props.boardSwapTarget.booking;
    const activePersons = (b.persons || []).filter((p) => p.status !== 'removed');
    const currentBoard = props.boardSwapTarget.board || (b.boards || []).find((bd) =>
      (bd.person_no != null ? Number(bd.person_no) === Number(props.boardSwapTarget?.personNo) : activePersons.length <= 1)
    );
    if (!currentBoard) return null;
    const lastSeg = currentBoard.segments?.[currentBoard.segments.length - 1] || null;
    const currentEqId = lastSeg?.equipment_id;
    const currentEqName = lastSeg?.name || '智能板';
    const segStartMs = lastSeg?.start_at ? new Date(lastSeg.start_at).getTime() : (b.start_at ? new Date(b.start_at).getTime() : Date.now());
    const nowMs = props.getServerNow().getTime();
    const usedMins = Math.max(0, Math.floor((nowMs - segStartMs) / 60000));
    const usedText = `${Math.floor(usedMins / 60)} 小時 ${usedMins % 60} 分`;
    const swapGrace = props.floorData?.board_swap_grace_minutes ?? 10;
    const { options: boundaryOptions, suggested: suggestedBoundary } = swapBoundaryOptions(segStartMs, nowMs, { grace: swapGrace });
    const activeBoundary = props.selectedBoundary !== null ? props.selectedBoundary : suggestedBoundary;

    return (
      <ResponsivePanel
        isOpen={Boolean(props.boardSwapTarget)} onClose={props.onCloseBoardSwap} title="換板"
        subtitle={`${props.boardSwapTarget.seatCode || '未排座'} 第 ${props.boardSwapTarget.personNo} 位 · 目前 ${currentEqName}，${formatTimeHHmm(segStartMs)} 起已用 ${usedText}`}
        footer={
          <div className="flex items-center justify-between">
            <Button variant="secondary" size="md" onClick={props.onCloseBoardSwap} disabled={props.swapSubmitting}>取消</Button>
            <Button variant={props.selectedSwapSize === 'return' ? 'danger' : 'primary'} size="md"
              onClick={() => currentBoard.unit_group && props.onConfirmSwap(currentBoard.unit_group, activeBoundary)}
              disabled={props.floorOffline || !props.selectedSwapSize || props.swapSubmitting}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined}
            >
              {props.swapSubmitting ? '處理中...' : (props.selectedSwapSize === 'return' ? '確認歸還' : '確認換板')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          {props.swapError && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0" /><span>{props.swapError}</span>
            </div>
          )}
          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">換成</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {props.boardUsage.map((item) => {
                const isCurrent = item.equipment_id === currentEqId;
                const stockLeft = Math.max(0, item.total - item.in_use);
                const isOutOfStock = stockLeft <= 0;
                const isSelected = props.selectedSwapSize === item.equipment_id;
                return (
                  <button key={item.equipment_id} type="button" disabled={isCurrent || isOutOfStock} onClick={() => props.onSelectSwapSize(item.equipment_id)}
                    className={`p-3 rounded-2xl border text-left transition relative ${
                      isSelected ? 'border-sg-brown bg-sg-paper/60 ring-2 ring-sg-brown'
                        : isCurrent || isOutOfStock ? 'border-sg-line bg-gray-50 opacity-50 cursor-not-allowed'
                        : 'border-sg-line bg-white hover:border-sg-brown/50'
                    }`}
                  >
                    <div className="font-bold text-[14px] text-sg-ink">
                      {item.name} {item.status_note ? `(${item.status_note})` : ''}
                      {isCurrent && <span className="ml-1 text-[11px] text-sg-muted font-normal">(目前尺寸)</span>}
                    </div>
                    <div className="text-[12px] text-sg-muted mt-0.5">NT${item.hourly_rate || 120} / 小時 · {isOutOfStock ? '剩 0 台' : `剩 ${stockLeft} 台`}</div>
                  </button>
                );
              })}
              <button type="button" onClick={() => props.onSelectSwapSize('return')}
                className={`p-3 rounded-2xl border text-left transition relative ${
                  props.selectedSwapSize === 'return' ? 'border-sg-danger bg-red-50 ring-2 ring-sg-danger' : 'border-sg-line bg-white hover:border-sg-danger/50'
                }`}
              >
                <div className="font-bold text-[14px] text-sg-danger">不用了，歸還</div>
                <div className="text-[12px] text-sg-muted mt-0.5">提前結束租借，庫存將自歸還時間點釋出</div>
              </button>
            </div>
          </div>

          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-1">換板時間</span>
            <div className="flex items-center gap-2 mb-1.5">
              {boundaryOptions.map((opt: number) => (
                <button key={opt} type="button" onClick={() => props.onSelectBoundary(opt)}
                  className={`px-3 py-1.5 rounded-xl text-[13px] font-bold border transition ${
                    activeBoundary === opt ? 'bg-sg-brown text-white border-sg-brown' : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown/40'
                  }`}
                >
                  {formatTimeHHmm(opt)}{opt === suggestedBoundary && <span className="ml-1 text-[10px] opacity-80">(建議)</span>}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-sg-muted">
              {props.selectedSwapSize === 'return'
                ? `現在 ${formatTimeHHmm(nowMs)}，以半小時取整（超過 ${swapGrace} 分鐘才算下一個半小時）：於 ${formatTimeHHmm(activeBoundary)} 歸還結算。`
                : `現在 ${formatTimeHHmm(nowMs)}，以半小時取整（超過 ${swapGrace} 分鐘才算下一個半小時）：${formatTimeHHmm(activeBoundary)} 前算${currentEqName}，之後算新尺寸。`}
            </p>
          </div>

          {props.selectedSwapSize && (
            <div data-testid="board-swap-preview" className="p-3.5 rounded-2xl bg-sg-paper/40 border border-sg-line text-[12px] space-y-1.5">
              {props.boardPreview.loading ? <div className="text-sg-muted font-medium">計算帳單預覽中...</div>
                : props.boardPreview.error ? <div className="text-red-700 font-medium">{props.boardPreview.error}</div>
                : props.boardPreview.data ? (
                  <>
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-bold text-sg-ink">這台板子</span>
                      <span className="font-num text-[15px] font-bold text-sg-ink" data-testid="board-swap-preview-amounts">
                        NT${props.boardPreview.data.board_amount_before} → NT${props.boardPreview.data.board_amount_after}
                      </span>
                    </div>
                    {(props.boardPreview.data.board?.discount ?? 0) > 0 && (
                      <div className="flex justify-between text-sg-green font-medium">
                        <span>合計 {props.boardPreview.data.board?.H} 小時買送折抵</span>
                        <span>−NT${props.boardPreview.data.board?.discount}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-sg-line flex justify-between items-center text-[13px]">
                      <span className="font-bold text-sg-ink">這位客人應收合計</span>
                      <span className="font-num text-[16px] font-bold text-sg-ink">NT${props.boardPreview.data.person_total_after}</span>
                    </div>
                  </>
                ) : null}
            </div>
          )}
        </div>
      </ResponsivePanel>
    );
  };

  const modalBookingSlots = getBookingHourSlots(props.addBoardModalTarget?.booking);
  const selectedAddBoardEq = props.boardUsage.find((b) => b.equipment_id === props.selectedAddBoardEqId);
  const isSelectedOutOfStock = !selectedAddBoardEq || (selectedAddBoardEq.total - selectedAddBoardEq.in_use) <= 0;
  const allBoardsOutOfStock = props.boardUsage.length > 0 && props.boardUsage.every((b) => (b.total - b.in_use) <= 0);
  const addBoardHours = (() => {
    if (!props.addBoardFromTime || !props.addBoardToTime) return 0;
    const f = props.addBoardFromTime.split(':').map(Number);
    const t = props.addBoardToTime.split(':').map(Number);
    let diff = (t[0] * 60 + (t[1] || 0)) - (f[0] * 60 + (f[1] || 0));
    if (diff <= 0 && t[0] < f[0]) diff += 24 * 60;
    return Math.max(0, Math.ceil(diff / 60));
  })();
  const addBoardTotalPrice = addBoardHours * (selectedAddBoardEq?.hourly_rate || 0);

  return (
    <>
      {renderBoardSwapModal()}

      <ResponsivePanel
        isOpen={Boolean(props.showAddPersonModalTarget)}
        onClose={props.onCloseAddPersonModal}
        title="現場加人"
        subtitle={`${props.showAddPersonModalTarget?.name} · 目前 ${props.showAddPersonModalTarget?.pax} 位`}
        footer={
          <div className="flex items-center justify-between">
            <Button variant="secondary" size="md" onClick={props.onCloseAddPersonModal}>取消</Button>
            <Button variant="primary" size="md" data-testid="confirm-add-person-btn"
              disabled={props.floorOffline || !props.selectedAddPersonSeat || props.addPersonSubmitting}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={() => props.onAddPersonSubmit(false)}
            >
              {props.addPersonSubmitting ? '處理中...' : '確認入座並計時'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          <p className="text-[12px] text-sg-muted">請為新加入的顧客選擇入座空位（只能選空位）：</p>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {props.activeSeats.map((s) => {
              const isUnavailable = isSeatOccupied(props.seatStatesMap[s.code]) || (props.showAddPersonModalTarget?.assigned_seats || []).includes(s.code);
              const isSelected = props.selectedAddPersonSeat === s.code;
              return (
                <button key={s.code} type="button" data-testid={`seat-select-${s.code}`} disabled={isUnavailable}
                  onClick={() => props.onSelectAddPersonSeat(s.code)}
                  className={`p-2.5 rounded-xl border text-center transition ${
                    isUnavailable ? 'bg-gray-100 text-gray-400 border-sg-line cursor-not-allowed opacity-50'
                      : isSelected ? 'bg-sg-selected border-sg-brown text-sg-brown ring-2 ring-sg-brown'
                      : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown cursor-pointer'
                  }`}
                >
                  <span className="block text-[13px] font-bold font-num">{s.code}</span>
                  <span className="block text-[10px] opacity-80">{isUnavailable ? '已佔用' : isSelected ? '已選取' : '空位'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </ResponsivePanel>

      <ConfirmPanel
        isOpen={Boolean(props.overCapacityTarget)} onClose={props.onCloseOverCapacity}
        onConfirm={() => props.onAddPersonSubmit(true)} title="人數已達上限" message="該時段預約人數已達上限，是否仍然加入？" confirmText="仍然加入"
      />

      <ResponsivePanel
        isOpen={Boolean(props.addBoardModalTarget)} onClose={props.onCloseAddBoardModal} title="加租智能板"
        subtitle={`${props.addBoardModalTarget?.booking?.name || ''} · 第 ${props.addBoardModalTarget?.personNo} 位`}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button variant="secondary" size="md" onClick={props.onCloseAddBoardModal} disabled={props.addBoardSubmitting}>取消</Button>
            <Button variant="primary" size="md" data-testid="confirm-add-board-btn"
              disabled={props.floorOffline || !props.selectedAddBoardEqId || isSelectedOutOfStock || allBoardsOutOfStock || props.addBoardSubmitting || addBoardHours <= 0}
              title={props.floorOffline ? FLOOR_OFFLINE_MSG : undefined} onClick={props.onAddBoardSubmit}
            >
              {props.addBoardSubmitting ? '處理中...' : '確認加租'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          {Boolean(props.addBoardModalTarget?.booking?.is_paid || props.addBoardModalTarget?.booking?.billing?.status === 'paid' || props.addBoardModalTarget?.booking?.billing_status === 'paid' || props.addBoardModalTarget?.person?.paid) && (
            <div data-testid="add-board-after-payment-notice" className="p-3 bg-amber-50 text-amber-900 text-xs font-bold rounded-xl border border-amber-200">
              第 {props.addBoardModalTarget?.personNo} 位已結帳，這台智能板的費用會在歸還時算出，列為待補收
            </div>
          )}
          {props.addBoardError && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0" /><span>{props.addBoardError}</span>
            </div>
          )}
          {allBoardsOutOfStock && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0" /><span>目前所有尺寸智能板皆無庫存，無法加租</span>
            </div>
          )}
          <div>
            <span className="text-[13px] font-bold text-sg-ink block mb-2">選擇尺寸</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {props.boardUsage.map((item) => {
                const stockLeft = Math.max(0, item.total - item.in_use);
                const isOutOfStock = stockLeft <= 0;
                const isSelected = props.selectedAddBoardEqId === item.equipment_id;
                return (
                  <button key={item.equipment_id} type="button" data-testid={`board-choice-${item.equipment_id}`} disabled={isOutOfStock}
                    onClick={() => props.onSelectAddBoardEqId(item.equipment_id)}
                    className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between ${
                      isOutOfStock ? 'bg-gray-100 border-sg-line opacity-50 cursor-not-allowed'
                        : isSelected ? 'bg-sg-selected border-sg-brown shadow-xs'
                        : 'bg-white border-sg-line hover:border-sg-brown cursor-pointer'
                    }`}
                  >
                    <div><div className="font-bold text-[13px] text-sg-ink">{item.name}</div><div className="text-[11px] text-sg-muted mt-0.5">NT${item.hourly_rate ?? 0} / 時</div></div>
                    <div className="mt-2 text-[11px] font-bold">{isOutOfStock ? <span className="text-sg-danger">已無庫存</span> : <span className="text-sg-sage font-num">剩餘 {stockLeft} 台</span>}</div>
                  </button>
                );
              })}
            </div>
            {props.boardUsage.length === 0 && <div className="p-3 bg-amber-50 text-amber-800 text-xs rounded-xl border border-amber-200">暫無可用的智能板配置</div>}
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[12px] font-bold text-sg-ink block mb-1">開始時間</label>
              <div className="flex flex-wrap gap-1.5 mb-1.5" data-testid="add-board-from-chips">
                {(modalBookingSlots.length > 1 ? modalBookingSlots.slice(0, -1) : (props.addBoardFromTime ? [props.addBoardFromTime] : [])).map((slot) => (
                  <button key={slot} type="button" data-testid={`from-chip-${slot}`}
                    onClick={() => {
                      props.onChangeAddBoardFromTime(slot);
                      if (props.addBoardToTime <= slot) {
                        const later = modalBookingSlots.filter((s) => s > slot);
                        props.onChangeAddBoardToTime(later[later.length - 1] || later[0] || slot);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-num font-bold transition cursor-pointer ${
                      props.addBoardFromTime === slot ? 'bg-sg-brown text-white border-sg-brown shadow-xs' : 'bg-white border-sg-line text-sg-ink hover:border-sg-brown'
                    }`}
                  >{slot}</button>
                ))}
              </div>
              <input type="text" data-testid="add-board-from-time" value={props.addBoardFromTime} onChange={(e) => props.onChangeAddBoardFromTime(e.target.value)} placeholder="19:00" className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-num text-[13px] bg-sg-paper/30 focus:outline-none focus:border-sg-brown" />
            </div>
            <div>
              <label className="text-[12px] font-bold text-sg-ink block mb-1">結束時間</label>
              <div className="flex flex-wrap gap-1.5 mb-1.5" data-testid="add-board-to-chips">
                {(modalBookingSlots.length > 1 ? modalBookingSlots.filter((s) => s > props.addBoardFromTime) : (props.addBoardToTime ? [props.addBoardToTime] : [])).map((slot) => (
                  <button key={slot} type="button" data-testid={`to-chip-${slot}`} onClick={() => props.onChangeAddBoardToTime(slot)}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-num font-bold transition cursor-pointer ${
                      props.addBoardToTime === slot ? 'bg-sg-brown text-white border-sg-brown shadow-xs' : 'bg-white border-sg-line text-sg-ink hover:border-sg-brown'
                    }`}
                  >{slot}</button>
                ))}
              </div>
              <input type="text" data-testid="add-board-to-time" value={props.addBoardToTime} onChange={(e) => props.onChangeAddBoardToTime(e.target.value)} placeholder="21:00" className="w-full px-3 py-1.5 rounded-xl border border-sg-line font-num text-[13px] bg-sg-paper/30 focus:outline-none focus:border-sg-brown" />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-sg-paper border border-sg-line/60 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-sg-ink">預估費用</span>
              <span className="text-[14px] font-bold text-sg-brown font-num">{addBoardHours > 0 ? `${addBoardHours} 小時 · NT$${addBoardTotalPrice}` : '0 小時 · NT$0'}</span>
            </div>
            {props.floorData?.equipment_discount?.enabled && (
              <div className="text-[11px] text-sg-muted" data-testid="add-board-discount-hint">
                結帳時會自動套用買 {props.floorData.equipment_discount.buy_hours} 送 {props.floorData.equipment_discount.free_hours} 優惠
                {props.floorData.equipment_discount.tier2_enabled ? `（或買 ${props.floorData.equipment_discount.tier2_buy_hours} 送 ${props.floorData.equipment_discount.tier2_free_hours}）` : ''}
              </div>
            )}
          </div>
        </div>
      </ResponsivePanel>
    </>
  );
}
