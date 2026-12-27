import type { Dispatch, SetStateAction } from 'react';
import { ChevronDown, ChevronRight, Save } from 'lucide-react';
import type { AllocatePreviewResponseDto } from '../../../api/seatLayouts';
import Button from '../../customer/Button';
import {
  DEFAULT_WEIGHTS,
  type LayoutRules,
  type SeatLayoutData,
  type SeatLayoutZone,
  type ZoneId
} from './seatLayoutTypes';
import ZoneOrderPanel from './ZoneOrderPanel';
import LayoutAllocationPreviewCard from './LayoutAllocationPreviewCard';

export interface LayoutWeightsPanelProps {
  layout: SeatLayoutData;
  zoneOrderList: SeatLayoutZone[];
  layoutRules: LayoutRules;
  setLayoutRules: Dispatch<SetStateAction<LayoutRules>>;
  showAdvancedWeights: boolean;
  setShowAdvancedWeights: Dispatch<SetStateAction<boolean>>;
  draggedZoneIdx: number | null;
  setDraggedZoneIdx: Dispatch<SetStateAction<number | null>>;
  editingZoneId: ZoneId | null;
  setEditingZoneId: Dispatch<SetStateAction<ZoneId | null>>;
  editingZoneName: string;
  setEditingZoneName: Dispatch<SetStateAction<string>>;
  isAddingZone: boolean;
  setIsAddingZone: Dispatch<SetStateAction<boolean>>;
  newZoneName: string;
  setNewZoneName: Dispatch<SetStateAction<string>>;
  zoneError: string;
  setZoneError: Dispatch<SetStateAction<string>>;
  getZoneTableSummary: (zoneId: ZoneId) => string;
  onMoveZone: (fromIdx: number, toIdx: number) => void;
  onStartRenameZone: (zone: SeatLayoutZone) => void;
  onConfirmRenameZone: (zoneId: ZoneId) => void;
  onDeleteZone: (zoneId: ZoneId) => void;
  onStartAddZone: () => void;
  onConfirmAddZone: () => void;
  testPax: number;
  setTestPax: Dispatch<SetStateAction<number>>;
  testResult: AllocatePreviewResponseDto | null;
  testing: boolean;
  onTestAllocation: (
    paxToTest?: number,
    rulesToTest?: LayoutRules,
    zonesToTest?: SeatLayoutZone[]
  ) => void;
  showUnsavedDraftPrompt: boolean;
  saving: boolean;
  savingRules: boolean;
  onSaveDraft: () => void;
  onSaveRules: () => void;
}

const WEIGHT_INPUTS: ReadonlyArray<{ key: keyof typeof DEFAULT_WEIGHTS; label: string }> = [
  { key: 'zone', label: '換區 (zone)' },
  { key: 'zone_fill_first', label: '坐滿前區 (zone_fill_first)' },
  { key: 'opposite', label: '對面有人 (opposite)' },
  { key: 'beside', label: '緊鄰有人 (beside)' },
  { key: 'second', label: '次選 (second)' },
  { key: 'last', label: '避開 (last)' },
  { key: 'split', label: '拆桌 (split)' }
];

export default function LayoutWeightsPanel(props: LayoutWeightsPanelProps) {
  const {
    layout,
    zoneOrderList,
    layoutRules,
    setLayoutRules,
    showAdvancedWeights,
    setShowAdvancedWeights,
    testPax,
    setTestPax,
    testResult,
    testing,
    onTestAllocation,
    showUnsavedDraftPrompt,
    saving,
    savingRules,
    onSaveDraft,
    onSaveRules
  } = props;

  const zonesCount = zoneOrderList.length || layout.zones?.length || 0;
  const hasThreeOrMoreZones = zonesCount >= 3;
  const firstZoneName = zoneOrderList[0]?.name || layout.zones?.[0]?.name || '前區';
  const secondZoneName = zoneOrderList[1]?.name || layout.zones?.[1]?.name || '後區';

  return (
    <div className="bg-white rounded-3xl border border-sg-line p-6 space-y-6 shadow-xs max-w-4xl mx-auto">
      <div className="border-b border-sg-line pb-3 flex items-center justify-between">
        <div>
          <h2 className="text-[17px] font-bold text-sg-ink">排位規則與試算預覽</h2>
          <p className="text-[12px] text-sg-muted mt-0.5">
            設定區域排位順序、同區分散規則與跨區策略，並可即時試算下一組排位。
          </p>
        </div>
      </div>

      <ZoneOrderPanel
        layout={layout}
        zoneOrderList={zoneOrderList}
        draggedZoneIdx={props.draggedZoneIdx}
        setDraggedZoneIdx={props.setDraggedZoneIdx}
        editingZoneId={props.editingZoneId}
        setEditingZoneId={props.setEditingZoneId}
        editingZoneName={props.editingZoneName}
        setEditingZoneName={props.setEditingZoneName}
        isAddingZone={props.isAddingZone}
        setIsAddingZone={props.setIsAddingZone}
        newZoneName={props.newZoneName}
        setNewZoneName={props.setNewZoneName}
        zoneError={props.zoneError}
        setZoneError={props.setZoneError}
        getZoneTableSummary={props.getZoneTableSummary}
        onMoveZone={props.onMoveZone}
        onStartRenameZone={props.onStartRenameZone}
        onConfirmRenameZone={props.onConfirmRenameZone}
        onDeleteZone={props.onDeleteZone}
        onStartAddZone={props.onStartAddZone}
        onConfirmAddZone={props.onConfirmAddZone}
      />

      <div className="space-y-3 pt-2 border-t border-sg-line">
        <h3 className="text-[14px] font-bold text-sg-ink">同一區裡怎麼排</h3>
        <div className="space-y-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-sg-ink">
            <input
              type="checkbox"
              data-testid="rule-spread-tables"
              checked={layoutRules.spread_tables}
              onChange={(e) => {
                const next = { ...layoutRules, spread_tables: e.target.checked };
                setLayoutRules(next);
                onTestAllocation(testPax, next, zoneOrderList);
              }}
              className="w-4 h-4 accent-sg-brown rounded"
            />
            <span className="font-medium">小組先坐空桌的一側，桌子之間左右交錯（桌 1 左、桌 2 右、桌 3 左）</span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-sg-ink">
            <input
              type="checkbox"
              data-testid="rule-avoid-opposite"
              checked={layoutRules.avoid_opposite}
              onChange={(e) => {
                const next = { ...layoutRules, avoid_opposite: e.target.checked };
                setLayoutRules(next);
                onTestAllocation(testPax, next, zoneOrderList);
              }}
              className="w-4 h-4 accent-sg-brown rounded"
            />
            <span className="font-medium">每張桌都有人之後，才排對面有人的位置</span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-sg-ink">
            <input
              type="checkbox"
              data-testid="rule-avoid-beside"
              checked={layoutRules.avoid_beside}
              onChange={(e) => {
                const next = { ...layoutRules, avoid_beside: e.target.checked };
                setLayoutRules(next);
                onTestAllocation(testPax, next, zoneOrderList);
              }}
              className="w-4 h-4 accent-sg-brown rounded"
            />
            <span className="font-medium">盡量不讓陌生人並排坐</span>
          </label>
        </div>
      </div>

      <div className="space-y-3 pt-2 border-t border-sg-line">
        <h3 className="text-[14px] font-bold text-sg-ink">
          {hasThreeOrMoreZones ? '前面的區域每桌都有人之後' : `${firstZoneName}每桌都有人之後`}
        </h3>
        <div className="space-y-2.5">
          <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-sg-ink">
            <input
              type="radio"
              name="zone_mode"
              value="empty_tables_first"
              checked={layoutRules.zone_mode === 'empty_tables_first' || layoutRules.zone_mode === 'spread_across_zones'}
              onChange={(e) => {
                const next = { ...layoutRules, zone_mode: e.target.value };
                setLayoutRules(next);
                onTestAllocation(testPax, next, zoneOrderList);
              }}
              className="w-4 h-4 accent-sg-brown"
            />
            <span className="font-medium">
              {hasThreeOrMoreZones
                ? '前面的區域每桌都有人之後，先用下一區的空桌，最後才排對面'
                : `先用${secondZoneName}的空桌，最後才排對面（已採用）`}
            </span>
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer text-[13px] text-sg-ink">
            <input
              type="radio"
              name="zone_mode"
              value="fill_zone_first"
              checked={layoutRules.zone_mode === 'fill_zone_first'}
              onChange={(e) => {
                const next = { ...layoutRules, zone_mode: e.target.value };
                setLayoutRules(next);
                onTestAllocation(testPax, next, zoneOrderList);
              }}
              className="w-4 h-4 accent-sg-brown"
            />
            <span className="font-medium">
              {hasThreeOrMoreZones
                ? '前面的區域坐滿才排下一區'
                : `${firstZoneName}全部坐滿才排${secondZoneName}`}
            </span>
          </label>
        </div>
      </div>

      <div className="p-3.5 bg-sg-paper rounded-2xl border border-sg-line text-[13px] text-sg-ink leading-relaxed">
        4 位坐整張空桌 · 3 位坐一側加對面一位 · 5 位以上坐同區相鄰兩桌。冷氣出風口等「最後才排」的座位，其他座位都滿了才會用。
      </div>

      <div className="pt-2 border-t border-sg-line">
        <button
          type="button"
          onClick={() => setShowAdvancedWeights((v) => !v)}
          className="flex items-center gap-1.5 text-[13px] font-bold text-sg-muted hover:text-sg-ink transition"
        >
          {showAdvancedWeights ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <span>進階：分數</span>
        </button>

        {showAdvancedWeights && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 p-4 bg-sg-paper rounded-2xl border border-sg-line text-[12px]">
            {WEIGHT_INPUTS.map((item) => (
              <div key={String(item.key)}>
                <label className="font-bold text-sg-muted block mb-1">{item.label}</label>
                <input
                  type="number"
                  value={layoutRules.weights?.[item.key] ?? DEFAULT_WEIGHTS[item.key]}
                  onChange={(e) => {
                    const w = { ...layoutRules.weights, [item.key]: Number(e.target.value) || 0 };
                    const next = { ...layoutRules, weights: w };
                    setLayoutRules(next);
                    onTestAllocation(testPax, next, zoneOrderList);
                  }}
                  className="w-full px-2.5 py-1 rounded-xl border border-sg-line bg-white font-num font-bold"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <LayoutAllocationPreviewCard
        layout={layout}
        zoneOrderList={zoneOrderList}
        layoutRules={layoutRules}
        testPax={testPax}
        setTestPax={setTestPax}
        testResult={testResult}
        testing={testing}
        onTestAllocation={onTestAllocation}
      />

      <div className="pt-2 border-t border-sg-line space-y-3">
        {showUnsavedDraftPrompt && (
          <div
            data-testid="unsaved-draft-rules-prompt"
            className="p-3.5 rounded-2xl bg-sg-danger-soft text-sg-danger text-[13px] font-bold flex flex-wrap items-center justify-between gap-2"
          >
            <span>版面有修改還沒儲存，請先按「儲存草稿」，再儲存排位規則。</span>
            <Button
              variant="secondary"
              size="sm"
              data-testid="rules-prompt-save-draft-btn"
              onClick={onSaveDraft}
              loading={saving}
            >
              <Save className="w-3.5 h-3.5 mr-1" />
              儲存草稿
            </Button>
          </div>
        )}
        <button
          type="button"
          data-testid="save-rules-btn"
          onClick={onSaveRules}
          disabled={savingRules}
          className="w-full py-3 rounded-2xl bg-sg-brown text-white font-bold text-[15px] hover:bg-sg-brown/90 transition shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{savingRules ? '儲存中...' : '儲存排位規則'}</span>
        </button>
      </div>
    </div>
  );
}
