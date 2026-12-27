import type { ChangeEvent, Dispatch, RefObject, SetStateAction } from 'react';
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  Columns,
  DoorOpen,
  Image as ImageIcon,
  PenTool,
  Plus,
  Store
} from 'lucide-react';
import type {
  AlignMode,
  EditorTool,
  PresetKind,
  SeatLayoutZone,
  ZoneId
} from './seatLayoutTypes';

export interface SeatToolbarProps {
  zones: SeatLayoutZone[];
  currentZoneId: ZoneId | null;
  onChangeCurrentZone: (rawVal: string) => void;
  activeTool: EditorTool;
  setActiveTool: Dispatch<SetStateAction<EditorTool>>;
  drawingPointsCount: number;
  setDrawingPoints: Dispatch<SetStateAction<number[][]>>;
  onFinishDrawing: () => void;
  onAddPreset: (type: PresetKind) => void;
  onAddEnvRect: (type: 'door' | 'counter' | 'pillar') => void;
  fileInputRef: RefObject<HTMLInputElement>;
  onBgImageUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  selectedTableIdsCount: number;
  selectedSeatCodesCount: number;
  onAlign: (mode: AlignMode) => void;
}

export default function SeatToolbar({
  zones,
  currentZoneId,
  onChangeCurrentZone,
  activeTool,
  setActiveTool,
  drawingPointsCount,
  setDrawingPoints,
  onFinishDrawing,
  onAddPreset,
  onAddEnvRect,
  fileInputRef,
  onBgImageUpload,
  selectedTableIdsCount,
  selectedSeatCodesCount,
  onAlign
}: SeatToolbarProps) {
  const totalSelected = selectedTableIdsCount + selectedSeatCodesCount;

  return (
    <>
      {/* Editor Action Toolbar */}
      <div className="hidden md:flex bg-white p-2.5 rounded-2xl border border-sg-line shadow-xs flex-wrap items-center justify-between gap-2 text-[12px]">
        {/* Presets to Add */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-sg-muted text-[11px] uppercase mr-1">新增桌型：</span>
          <button
            type="button"
            data-testid="preset-4p"
            onClick={() => onAddPreset('4p')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition active:scale-95"
          >
            <Plus className="w-3 h-3 text-sg-brown" /> 4人對面桌
          </button>
          <button
            type="button"
            data-testid="preset-long"
            onClick={() => onAddPreset('long')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition active:scale-95"
          >
            <Plus className="w-3 h-3 text-sg-brown" /> 長桌
          </button>
          <button
            type="button"
            data-testid="preset-round"
            onClick={() => onAddPreset('round')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition active:scale-95"
          >
            <Plus className="w-3 h-3 text-sg-brown" /> 圓桌
          </button>
          <button
            type="button"
            data-testid="preset-single"
            onClick={() => onAddPreset('single')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition active:scale-95"
          >
            <Plus className="w-3 h-3 text-sg-brown" /> 單人座位
          </button>
          <button
            type="button"
            data-testid="preset-standalone"
            onClick={() => onAddPreset('standalone')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition active:scale-95"
          >
            <Plus className="w-3 h-3 text-sg-brown" /> 單獨座位
          </button>
          <label className="flex items-center gap-1 ml-1 text-[11px] font-bold text-sg-muted">
            <span>放在：</span>
            <select
              data-testid="new-table-zone-select"
              value={currentZoneId ?? ''}
              onChange={(e) => onChangeCurrentZone(e.target.value)}
              className="px-2 py-1 rounded-xl bg-white border border-sg-line font-bold text-sg-ink text-[12px]"
            >
              {zones.map((z) => (
                <option key={String(z.id)} value={String(z.id)}>{z.name}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Architectural & Background Tools */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-sg-muted text-[11px] uppercase mr-1">環境物件：</span>
          <button
            type="button"
            data-testid="draw-wall-btn"
            onClick={() => {
              setActiveTool((t) => (t === 'draw_wall' ? 'select' : 'draw_wall'));
              setDrawingPoints([]);
            }}
            className={`px-2.5 py-1 rounded-xl border font-bold flex items-center gap-1 transition ${
              activeTool === 'draw_wall' ? 'bg-sg-brown text-white border-sg-brown ring-2 ring-sg-peach' : 'bg-sg-paper text-sg-ink border-sg-line'
            }`}
          >
            <PenTool className="w-3 h-3" />
            <span>畫斜牆 / 牆面</span>
          </button>
          <button
            type="button"
            onClick={() => onAddEnvRect('door')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition"
          >
            <DoorOpen className="w-3 h-3 text-sg-brown" /> 門口
          </button>
          <button
            type="button"
            onClick={() => onAddEnvRect('counter')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition"
          >
            <Store className="w-3 h-3 text-sg-brown" /> 櫃檯
          </button>
          <button
            type="button"
            onClick={() => onAddEnvRect('pillar')}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition"
          >
            <Columns className="w-3 h-3 text-sg-brown" /> 柱子
          </button>

          <div className="h-4 w-px bg-sg-line mx-1" />

          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            onChange={onBgImageUpload}
            className="hidden"
          />
          <button
            type="button"
            data-testid="upload-bg-btn"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1 rounded-xl bg-sg-paper hover:bg-sg-paper/70 border border-sg-line font-bold flex items-center gap-1 text-sg-ink transition"
          >
            <ImageIcon className="w-3 h-3 text-sg-brown" />
            <span>上傳底圖</span>
          </button>
        </div>
      </div>

      {/* In-progress drawing hint bar */}
      {(activeTool === 'draw_wall' || activeTool === 'draw_window') && (
        <div className="bg-sg-peach/20 border border-sg-peach p-2.5 rounded-xl flex items-center justify-between text-[12px] font-bold text-sg-ink animate-fade-in">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-sg-brown" />
            <span>點擊畫布以放置頂點（支援斜線），目前已點 {drawingPointsCount} 個點</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="finish-wall-btn"
              onClick={onFinishDrawing}
              disabled={drawingPointsCount < 2}
              className="px-3 py-1 bg-sg-brown text-white rounded-lg disabled:opacity-40"
            >
              完成繪製
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawingPoints([]);
                setActiveTool('select');
              }}
              className="px-2 py-1 text-sg-muted hover:text-sg-ink"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Multi-selection Alignment Bar */}
      {totalSelected >= 2 && (
        <div className="bg-white p-2.5 rounded-xl border border-sg-brown/40 shadow-xs flex items-center justify-between text-[12px] animate-fade-in">
          <span className="font-bold text-sg-ink">已選取 {totalSelected} 個物件</span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => onAlign('left')} title="靠左對齊" className="p-1.5 hover:bg-sg-paper rounded"><AlignLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => onAlign('center_h')} title="水平置中" className="p-1.5 hover:bg-sg-paper rounded"><AlignCenter className="w-4 h-4" /></button>
            <button type="button" onClick={() => onAlign('right')} title="靠右對齊" className="p-1.5 hover:bg-sg-paper rounded"><AlignRight className="w-4 h-4" /></button>
            <div className="h-3 w-px bg-sg-line mx-1" />
            <button type="button" onClick={() => onAlign('top')} title="靠頂對齊" className="p-1.5 hover:bg-sg-paper rounded rotate-90"><AlignLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => onAlign('center_v')} title="垂直置中" className="p-1.5 hover:bg-sg-paper rounded"><AlignVerticalJustifyCenter className="w-4 h-4" /></button>
            <button type="button" onClick={() => onAlign('bottom')} title="靠底對齊" className="p-1.5 hover:bg-sg-paper rounded rotate-90"><AlignRight className="w-4 h-4" /></button>
            <div className="h-3 w-px bg-sg-line mx-1" />
            <button type="button" disabled={totalSelected < 3} onClick={() => onAlign('dist_h')} title="水平平均分布" className="p-1.5 hover:bg-sg-paper rounded disabled:opacity-40"><AlignHorizontalJustifyCenter className="w-4 h-4" /></button>
            <button type="button" disabled={totalSelected < 3} onClick={() => onAlign('dist_v')} title="垂直平均分布" className="p-1.5 hover:bg-sg-paper rounded disabled:opacity-40"><AlignVerticalJustifyCenter className="w-4 h-4" /></button>
          </div>
        </div>
      )}
    </>
  );
}
