import { Pencil } from 'lucide-react';
import type { HistoryReservationDto } from '../../../api/history';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import CancelPolicyNote from '../CancelPolicyNote';
import { Card } from '../Card';
import StoreContactCard from '../StoreContactCard';
import ConfirmSheet from '../sheets/ConfirmSheet';

export interface HistoryNotesCardProps {
  customerNote?: string | null;
  editingNote: boolean;
  setEditingNote: (editing: boolean) => void;
  noteDraft: string;
  setNoteDraft: (draft: string) => void;
  noteChips: readonly string[];
  savingNote: boolean;
  onSaveNote: () => void | Promise<void>;
}

export function HistoryNotesCard({
  customerNote,
  editingNote,
  setEditingNote,
  noteDraft,
  setNoteDraft,
  noteChips,
  savingNote,
  onSaveNote
}: HistoryNotesCardProps) {
  return (
    <Card gap={6}>
      <div className="flex justify-between items-center">
        <div className="text-[14px] font-bold">備註</div>
        {!editingNote && (
          <Button
            variant="text"
            size="sm"
            icon={<Pencil className="w-[15px] h-[15px]" />}
            onClick={() => setEditingNote(true)}
            className="text-sg-brown"
          >
            編輯
          </Button>
        )}
      </div>

      {editingNote ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-[6px]">
            {noteChips.map((tag) => {
              const isTagActive = (noteDraft || '').includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    let current = (noteDraft || '').trim();
                    if (current.includes(tag)) {
                      const regex = new RegExp(`(^|，|\\s*)${tag}(，|\\s*|$)`, 'g');
                      current = current.replace(regex, '，').replace(/^，|，$/g, '').replace(/，{2,}/g, '，').trim();
                    } else {
                      current = current ? `${current}，${tag}` : tag;
                    }
                    setNoteDraft(current);
                  }}
                  className={`min-h-[32px] px-[10px] py-[3px] rounded-full text-[12px] font-bold transition select-none ${
                    isTagActive
                      ? 'bg-sg-brown-soft text-sg-brown'
                      : 'bg-sg-full-soft text-sg-muted hover:text-sg-ink'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <textarea
            rows={2}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="也可以直接打字寫其他需求"
            maxLength={120}
            className="w-full rounded-[10px] border-[1.5px] border-sg-line bg-sg-paper px-[10px] py-2 text-[16px] text-sg-ink placeholder:text-sg-full focus:border-sg-brown focus:outline-none resize-none"
          />

          <div className="flex gap-2 justify-end mt-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={savingNote}
              onClick={() => setEditingNote(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={savingNote}
              disabled={savingNote}
              onClick={onSaveNote}
            >
              儲存
            </Button>
          </div>
        </div>
      ) : (
        <div className="text-[13px] text-sg-muted">
          {customerNote || '沒有備註'}
        </div>
      )}
    </Card>
  );
}

export interface HistoryCancelSheetsProps {
  reservation: HistoryReservationDto;
  cancelSummary: string;
  globalSettings?: Record<string, unknown> | null;
  showCancelPolicy: boolean;
  setShowCancelPolicy: (open: boolean) => void;
  showCancelConfirm: boolean;
  setShowCancelConfirm: (open: boolean) => void;
  showPoolCancelConfirm: boolean;
  setShowPoolCancelConfirm: (open: boolean) => void;
  cancelling: boolean;
  onConfirmCancel: (opts?: { confirmNoTransfer?: boolean }) => void | Promise<void>;
}

export function HistoryCancelSheets({
  reservation: r,
  cancelSummary,
  globalSettings,
  showCancelPolicy,
  setShowCancelPolicy,
  showCancelConfirm,
  setShowCancelConfirm,
  showPoolCancelConfirm,
  setShowPoolCancelConfirm,
  cancelling,
  onConfirmCancel
}: HistoryCancelSheetsProps) {
  return (
    <>
      <BottomSheet
        isOpen={showCancelPolicy}
        onClose={() => setShowCancelPolicy(false)}
        title="取消與退款規則"
      >
        <div className="grid gap-3 pb-2">
          <CancelPolicyNote globalSettings={globalSettings} showHeading={false} />
          <StoreContactCard
            title="需要協助退改嗎？"
            message="隨時可用 LINE 或電話聯絡我們"
            globalSettings={globalSettings}
          />
        </div>
      </BottomSheet>

      <ConfirmSheet
        isOpen={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => onConfirmCancel()}
        loading={cancelling}
        title="確定取消這筆預約？"
        summary={cancelSummary}
        description={
          r.is_self_service && r.prepay?.status === 'pending_payment'
            ? '如果已經匯款，請先回報末五碼，不要取消；取消後匯款會對不到預約。'
            : '取消後名額會釋出，需要的話請重新預約。'
        }
        confirmText="確定取消"
        cancelText="先不要"
        confirmVariant="danger"
      />

      <ConfirmSheet
        isOpen={showPoolCancelConfirm}
        onClose={() => setShowPoolCancelConfirm(false)}
        onConfirm={() => onConfirmCancel({ confirmNoTransfer: true })}
        loading={cancelling}
        title="確定還沒有匯款？"
        summary={cancelSummary}
        description={`這筆有專屬匯款帳號（末五碼 ${String(r.prepay?.assigned_pool_account || '').slice(-5)}）。取消後帳號會收回，之後匯進來的錢無法自動對帳。確定還沒有匯款？`}
        confirmText="我確定還沒匯款"
        cancelText="先不要"
        confirmVariant="danger"
      />
    </>
  );
}
