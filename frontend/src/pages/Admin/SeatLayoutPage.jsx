import {
  Columns,
  Grid,
  Layers,
  Redo2,
  Save,
  Send,
  Sliders,
  Smartphone,
  Undo2,
  X
} from 'lucide-react';
import SegmentedTabs from '../../components/admin/SegmentedTabs';
import Button from '../../components/customer/Button';
import { useSeatLayoutEditor } from '../../components/admin/seatLayout/useSeatLayoutEditor';
import SeatToolbar from '../../components/admin/seatLayout/SeatToolbar';
import SeatCanvas from '../../components/admin/seatLayout/SeatCanvas';
import SeatInspectorPanel from '../../components/admin/seatLayout/SeatInspectorPanel';
import LayoutWeightsPanel from '../../components/admin/seatLayout/LayoutWeightsPanel';
import MobileSeatListTab from '../../components/admin/seatLayout/MobileSeatListTab';
import LayoutPublishModal from '../../components/admin/seatLayout/LayoutPublishModal';

export default function SeatLayoutPage() {
  const s = useSeatLayoutEditor();
  const canvasW = s.layout?.canvas_w || 1000;
  const canvasH = s.layout?.canvas_h || 625;
  const zones = s.zoneOrderList.length > 0 ? s.zoneOrderList : s.layout?.zones || [];

  const handleChangeCurrentZone = (rawVal) => {
    const zId = s.resolveZoneSelectValue(rawVal);
    s.currentZoneIdRef.current = zId;
    s.setCurrentZoneId(zId);
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12 select-none">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-sg-line shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-[12px] px-2.5 py-0.5 rounded-full font-bold ${s.layout?.status === 'published' ? 'bg-sg-sage-soft text-sg-sage-ink' : 'bg-sg-honey-soft text-sg-honey'}`}>
              {s.layout?.status === 'published' ? '已發布生效中' : '編輯草稿中'}
            </span>
            <span className="text-[12px] text-sg-muted">
              1 單位 = 1 公分 · 總座位數 <strong className="font-bold text-sg-ink font-num">{s.layout?.seats?.filter((seat) => seat.is_active !== false)?.length || 0}</strong> 席
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-sg-paper rounded-xl p-0.5 border border-sg-line mr-1">
            <button
              type="button"
              data-testid="undo-btn"
              disabled={s.historyIndex <= 0}
              onClick={s.handleUndo}
              title="復原 (Ctrl+Z)"
              className="p-1.5 rounded-lg text-sg-ink disabled:opacity-30 hover:bg-white transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="redo-btn"
              disabled={s.historyIndex >= s.history.length - 1}
              onClick={s.handleRedo}
              title="重做 (Ctrl+Y)"
              className="p-1.5 rounded-lg text-sg-ink disabled:opacity-30 hover:bg-white transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <Button
            variant="secondary"
            size="sm"
            data-testid="save-draft-btn"
            onClick={s.handleSaveDraft}
            loading={s.saving}
          >
            <Save className="w-4 h-4 mr-1.5" />
            儲存草稿
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={s.handlePreviewPublish}
            disabled={s.saving}
          >
            <Send className="w-4 h-4 mr-1.5" />
            發布生效
          </Button>
        </div>
      </div>

      {s.message && (
        <div className={`p-3.5 rounded-2xl text-[13px] font-bold flex items-center justify-between gap-2 animate-fade-in ${
          s.message.type === 'success' ? 'bg-sg-sage-soft text-sg-sage-ink' : 'bg-sg-danger-soft text-sg-danger'
        }`}>
          <span>{s.message.text}</span>
          <div className="flex items-center gap-2 shrink-0">
            {s.message.showSaveDraft && (
              <Button
                variant="secondary"
                size="sm"
                data-testid="message-save-draft-btn"
                onClick={s.handleSaveDraft}
                loading={s.saving}
              >
                儲存草稿
              </Button>
            )}
            <button type="button" onClick={() => s.setMessage(null)} className="text-[12px] opacity-75">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile list mode hint banner (Round 17 Item 2) */}
      <div className="md:hidden p-3.5 bg-sg-paper rounded-2xl border border-sg-line text-[12px] text-sg-muted flex items-start gap-2">
        <Smartphone className="w-4 h-4 text-sg-brown flex-shrink-0 mt-0.5" />
        <span>手機可以新增桌子、調整順序和座位標記；要拖曳擺放位置請用平板或電腦。</span>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 max-w-full">
        <div className="overflow-x-auto max-w-full no-scrollbar">
          <SegmentedTabs
            tabs={[
              { id: 'editor', label: '平面圖畫布', icon: <Layers className="w-4 h-4" /> },
              { id: 'rules', label: '排位規則與試算', icon: <Sliders className="w-4 h-4" /> },
              { id: 'mobile_list', label: '清單模式', icon: <Columns className="w-4 h-4" /> }
            ]}
            activeTab={s.activeTab}
            onChange={s.setActiveTab}
          />
        </div>

        <div className="flex items-center gap-2 text-[12px]">
          <button
            type="button"
            data-testid="grid-snap-toggle"
            onClick={() => s.setGridSnap((g) => !g)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border font-bold transition ${
              s.gridSnap ? 'bg-sg-brown text-white border-sg-brown' : 'bg-white text-sg-muted border-sg-line'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>對齊格點 ({s.layout?.grid_size || 10}cm)</span>
          </button>
        </div>
      </div>

      {/* TAB 1: VISUAL SVG EDITOR */}
      {s.activeTab === 'editor' && s.layout && (
        <div className="space-y-3">
          <SeatToolbar
            zones={zones}
            currentZoneId={s.currentZoneId}
            onChangeCurrentZone={handleChangeCurrentZone}
            activeTool={s.activeTool}
            setActiveTool={s.setActiveTool}
            drawingPointsCount={s.drawingPoints.length}
            setDrawingPoints={s.setDrawingPoints}
            onFinishDrawing={s.handleFinishDrawing}
            onAddPreset={s.handleAddPreset}
            onAddEnvRect={s.handleAddEnvRect}
            fileInputRef={s.fileInputRef}
            onBgImageUpload={s.handleBgImageUpload}
            selectedTableIdsCount={s.selectedTableIds.length}
            selectedSeatCodesCount={s.selectedSeatCodes.length}
            onAlign={s.handleAlign}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <SeatCanvas
              svgRef={s.svgRef}
              layout={s.layout}
              canvasW={canvasW}
              canvasH={canvasH}
              gridSnap={s.gridSnap}
              selectedTableId={s.selectedTableId}
              setSelectedTableId={s.setSelectedTableId}
              selectedSeatCode={s.selectedSeatCode}
              setSelectedSeatCode={s.setSelectedSeatCode}
              selectedElementId={s.selectedElementId}
              setSelectedElementId={s.setSelectedElementId}
              selectedTableIds={s.selectedTableIds}
              setSelectedTableIds={s.setSelectedTableIds}
              selectedSeatCodes={s.selectedSeatCodes}
              setSelectedSeatCodes={s.setSelectedSeatCodes}
              drawingPoints={s.drawingPoints}
              cursorPos={s.cursorPos}
              marquee={s.marquee}
              getCanvasCoords={s.getCanvasCoords}
              setDragInfo={s.setDragInfo}
              onPointerDown={s.handlePointerDown}
              onPointerMove={s.handlePointerMove}
              onPointerUp={s.handlePointerUp}
            />

            <SeatInspectorPanel
              layout={s.layout}
              setLayout={s.setLayout}
              zones={zones}
              selectedTableIds={s.selectedTableIds}
              selectedSeatCodes={s.selectedSeatCodes}
              selectedTable={s.selectedTable}
              selectedSeat={s.selectedSeat}
              selectedElement={s.selectedElement}
              setSelectedSeatCode={s.setSelectedSeatCode}
              commitLayoutChange={s.commitLayoutChange}
              setMessage={s.setMessage}
              resolveZoneSelectValue={s.resolveZoneSelectValue}
              onCopyTable={s.handleCopyTable}
              onDeleteTable={s.handleDeleteTable}
              onDeleteSeat={s.handleDeleteSeat}
              onDeleteElement={s.handleDeleteElement}
              onUpdateSelectedElement={s.updateSelectedElement}
              onUpdateDoorEntrance={s.updateDoorEntrance}
              onCopySelection={s.handleCopySelection}
              onDeleteSelection={s.handleDeleteSelection}
              onAlign={s.handleAlign}
              onToggleAdjacent={s.handleToggleAdjacent}
              onToggleOpposite={s.handleToggleOpposite}
              onOpenKioskPreview={() => s.setShowKioskPreview(true)}
            />
          </div>
        </div>
      )}

      {/* TAB: RULES & ALLOCATION PREVIEW */}
      {s.activeTab === 'rules' && s.layout && (
        <LayoutWeightsPanel
          layout={s.layout}
          zoneOrderList={s.zoneOrderList}
          layoutRules={s.layoutRules}
          setLayoutRules={s.setLayoutRules}
          showAdvancedWeights={s.showAdvancedWeights}
          setShowAdvancedWeights={s.setShowAdvancedWeights}
          draggedZoneIdx={s.draggedZoneIdx}
          setDraggedZoneIdx={s.setDraggedZoneIdx}
          editingZoneId={s.editingZoneId}
          setEditingZoneId={s.setEditingZoneId}
          editingZoneName={s.editingZoneName}
          setEditingZoneName={s.setEditingZoneName}
          isAddingZone={s.isAddingZone}
          setIsAddingZone={s.setIsAddingZone}
          newZoneName={s.newZoneName}
          setNewZoneName={s.setNewZoneName}
          zoneError={s.zoneError}
          setZoneError={s.setZoneError}
          getZoneTableSummary={s.getZoneTableSummary}
          onMoveZone={s.moveZone}
          onStartRenameZone={s.handleStartRenameZone}
          onConfirmRenameZone={s.handleConfirmRenameZone}
          onDeleteZone={s.handleDeleteZone}
          onStartAddZone={s.handleStartAddZone}
          onConfirmAddZone={s.handleConfirmAddZone}
          testPax={s.testPax}
          setTestPax={s.setTestPax}
          testResult={s.testResult}
          testing={s.testing}
          onTestAllocation={s.handleTestAllocation}
          showUnsavedDraftPrompt={s.showUnsavedDraftPrompt}
          saving={s.saving}
          savingRules={s.savingRules}
          onSaveDraft={s.handleSaveDraft}
          onSaveRules={s.handleSaveRules}
        />
      )}

      {/* TAB 2: MOBILE LIST MODE */}
      {s.activeTab === 'mobile_list' && s.layout && (
        <MobileSeatListTab
          layout={s.layout}
          zones={zones}
          currentZoneId={s.currentZoneId}
          onChangeCurrentZone={handleChangeCurrentZone}
          onAddPreset={s.handleAddPreset}
          onSelectSeat={s.setMobileEditingSeat}
        />
      )}

      <LayoutPublishModal
        layout={s.layout}
        showPublishConfirm={s.showPublishConfirm}
        setShowPublishConfirm={s.setShowPublishConfirm}
        saving={s.saving}
        publishDate={s.publishDate}
        previewPublishData={s.previewPublishData}
        manualOverrides={s.manualOverrides}
        setManualOverrides={s.setManualOverrides}
        editingOverrideRef={s.editingOverrideRef}
        setEditingOverrideRef={s.setEditingOverrideRef}
        onConfirmPublish={s.handleConfirmPublish}
        showKioskPreview={s.showKioskPreview}
        setShowKioskPreview={s.setShowKioskPreview}
      />
    </div>
  );
}
