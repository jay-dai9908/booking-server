import { Plus } from 'lucide-react';
import Button from '../../customer/Button';
import type {
  PresetKind,
  SeatLayoutData,
  SeatLayoutSeat,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';

export interface MobileSeatListTabProps {
  layout: SeatLayoutData;
  zones: SeatLayoutZone[];
  currentZoneId: ZoneId | null;
  onChangeCurrentZone: (rawVal: string) => void;
  onAddPreset: (type: PresetKind) => void;
  onSelectSeat: (seat: SeatLayoutSeat) => void;
}

export default function MobileSeatListTab({
  layout,
  zones,
  currentZoneId,
  onChangeCurrentZone,
  onAddPreset,
  onSelectSeat
}: MobileSeatListTabProps) {
  return (
    <div className="bg-white rounded-3xl border border-sg-line p-4 space-y-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-sg-line flex-wrap">
        <h2 className="text-[16px] font-bold text-sg-ink">桌子與座位清單</h2>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] font-bold text-sg-muted">
            <span>放在：</span>
            <select
              value={currentZoneId ?? ''}
              onChange={(e) => onChangeCurrentZone(e.target.value)}
              className="px-2 py-1 rounded-xl bg-white border border-sg-line font-bold text-sg-ink text-[12px]"
            >
              {zones.map((z) => (
                <option key={String(z.id)} value={String(z.id)}>{z.name}</option>
              ))}
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => onAddPreset('4p')}>
            <Plus className="w-4 h-4 mr-1" /> 新增 4 人桌
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        {(layout.zones || []).map((zone) => {
          const zoneTables = (layout.tables || []).filter((t) => t.zone_id === zone.id);
          return (
            <div key={String(zone.id)} className="space-y-2">
              <div className="bg-sg-paper px-3 py-1.5 rounded-xl font-bold text-[13px] text-sg-ink flex items-center justify-between">
                <span>{zone.name} {zone.note && `(${zone.note})`}</span>
                <span className="text-[11px] text-sg-muted font-normal">{zoneTables.length} 張桌子</span>
              </div>

              <div className="space-y-2 pl-2">
                {zoneTables.map((t) => {
                  const tSeats = (layout.seats || []).filter((s) => s.table_id === t.id);
                  return (
                    <div key={t.id} className="p-3 rounded-2xl border border-sg-line bg-white shadow-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[14px] text-sg-ink">
                          {t.label} ({t.shape === 'round' ? '圓桌' : t.arrangement === 'one_side' ? '長桌' : '四人桌'})
                        </span>
                        <span className="text-[12px] text-sg-muted font-num">{t.rotation || 0}°</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {tSeats.map((s) => (
                          <button
                            key={s.code}
                            type="button"
                            onClick={() => onSelectSeat(s)}
                            className={`px-2.5 py-1 rounded-xl text-[12px] font-bold border transition ${
                              s.is_active === false ? 'bg-sg-paper text-sg-muted border-sg-line line-through' : 'bg-white text-sg-ink border-sg-line hover:border-sg-brown'
                            }`}
                          >
                            {s.code}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
