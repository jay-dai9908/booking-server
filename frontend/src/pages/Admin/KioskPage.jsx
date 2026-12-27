import React from 'react';
import { AlertTriangle, CheckCircle2, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { useKioskAdminState } from '../../components/admin/kiosk/useKioskAdminState';
import { KioskOverviewTab } from '../../components/admin/kiosk/KioskOverviewTab';
import { KioskCarouselTab } from '../../components/admin/kiosk/KioskCarouselTab';
import { KioskFirmwareTab } from '../../components/admin/kiosk/KioskFirmwareTab';
import { KioskLogsTab } from '../../components/admin/kiosk/KioskLogsTab';
import { KioskGuideTab } from '../../components/admin/kiosk/KioskGuideTab';

const KIOSK_TABS = [
  { id: 'overview', label: '裝置概覽' },
  { id: 'carousel', label: '待機輪播' },
  { id: 'firmware', label: 'OTA 韌體' },
  { id: 'logs', label: '異常與紀錄' },
  { id: 'guide', label: '進店引導' }
];

export default function KioskPage() {
  const k = useKioskAdminState();
  const devices = k.overview?.devices || [];
  const primaryDevice = devices.find((d) => d.is_active) || devices[0] || null;

  return (
    <div className="space-y-5 max-w-full overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-800 flex items-center gap-2">
            <MonitorSmartphone className="w-6 h-6 text-sg-brown" />
            門口報到機
          </h1>
          <p className="text-sm text-stone-500 mt-0.5">
            查看門口報到機連線狀態、管理進場規則、備用開門密碼與進出紀錄
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void k.fetchOverview();
            void k.fetchLogs(k.logDate);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-sm font-medium text-stone-700"
        >
          <RefreshCw className="w-4 h-4" />
          重新整理
        </button>
      </div>

      {k.notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center gap-2 ${
            k.notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {k.notice.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{k.notice.text}</span>
        </div>
      )}

      {k.loading ? (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-stone-500">
          載入報到機資料中...
        </div>
      ) : (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="報到機設定分類"
            data-testid="kiosk-admin-tabs"
            className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-stone-200 shadow-xs"
          >
            {KIOSK_TABS.map((tab) => {
              const isSelected = k.activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`kiosk-tab-${tab.id}`}
                  onClick={() => k.setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                    isSelected
                      ? 'bg-sg-brown text-white shadow-2xs'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {k.activeTab === 'overview' && (
              <KioskOverviewTab
                overview={k.overview}
                rulesForm={k.rulesForm}
                setRulesForm={k.setRulesForm}
                savingRules={k.savingRules}
                onSaveRules={k.handleSaveRules}
                contactForm={k.contactForm}
                setContactForm={k.setContactForm}
                savingContact={k.savingContact}
                onSaveContact={k.handleSaveContact}
                newBackupCode={k.newBackupCode}
                setNewBackupCode={k.setNewBackupCode}
                backupCodeErr={k.backupCodeErr}
                setBackupCodeErr={k.setBackupCodeErr}
                savingBackupCode={k.savingBackupCode}
                revealedCode={k.revealedCode}
                revealingCode={k.revealingCode}
                onToggleRevealCode={k.handleToggleRevealCode}
                onChangeBackupCode={k.handleChangeBackupCode}
                newSetupPin={k.newSetupPin}
                setNewSetupPin={k.setNewSetupPin}
                setupPinErr={k.setupPinErr}
                setSetupPinErr={k.setSetupPinErr}
                savingSetupPin={k.savingSetupPin}
                onChangeSetupPin={k.handleChangeSetupPin}
              />
            )}

            {k.activeTab === 'carousel' && (
              <KioskCarouselTab
                slides={k.slides}
                loadingSlides={k.loadingSlides}
                slideTitle={k.slideTitle}
                setSlideTitle={k.setSlideTitle}
                slideDuration={k.slideDuration}
                setSlideDuration={k.setSlideDuration}
                slideCropMode={k.slideCropMode}
                setSlideCropMode={k.setSlideCropMode}
                slidePreviewDataUrl={k.slidePreviewDataUrl}
                slideImageData={k.slideImageData}
                uploadingSlide={k.uploadingSlide}
                slideError={k.slideError}
                onProcessImageFile={k.processImageFile}
                onUploadSlide={k.handleUploadSlide}
                onGenerateTestPattern={k.handleGenerateTestPattern}
                onToggleSlide={k.handleToggleSlide}
                onMoveSlide={k.handleMoveSlide}
                onDeleteSlide={k.handleDeleteSlide}
              />
            )}

            {k.activeTab === 'firmware' && (
              <KioskFirmwareTab
                todayMode={k.overview?.today_mode}
                primaryDevice={primaryDevice}
                firmwares={k.firmwares}
                loadingFirmwares={k.loadingFirmwares}
                fwTarget={k.fwTarget}
                setFwTarget={k.setFwTarget}
                savingFwTarget={k.savingFwTarget}
                fwFileBuffer={k.fwFileBuffer}
                fwFileVersion={k.fwFileVersion}
                fwFileNote={k.fwFileNote}
                setFwFileNote={k.setFwFileNote}
                uploadingFw={k.uploadingFw}
                fwError={k.fwError}
                onFwFileSelect={k.handleFwFileSelect}
                onUploadFirmware={k.handleUploadFirmware}
                onApplyFwPolicy={k.handleApplyFwPolicy}
                onDeleteFirmware={k.handleDeleteFirmware}
              />
            )}

            {k.activeTab === 'logs' && (
              <KioskLogsTab
                overview={k.overview}
                alertUserIds={k.alertUserIds}
                alertCandidates={k.alertCandidates}
                searchPhone={k.searchPhone}
                setSearchPhone={k.setSearchPhone}
                testingAlert={k.testingAlert}
                savingRecipients={k.savingRecipients}
                onAddRecipientByPhone={k.handleAddRecipientByPhone}
                onRemoveRecipient={k.handleRemoveRecipient}
                onSendTestAlert={k.handleSendTestAlert}
                onSaveRecipients={k.handleSaveRecipients}
                logDate={k.logDate}
                setLogDate={k.setLogDate}
                logs={k.logs}
                logsLoading={k.logsLoading}
              />
            )}

            {k.activeTab === 'guide' && (
              <KioskGuideTab
                overview={k.overview}
                rulesForm={k.rulesForm}
                ruleCopyForm={k.ruleCopyForm}
                setRuleCopyForm={k.setRuleCopyForm}
                savingRuleCopy={k.savingRuleCopy}
                onSaveRuleCopy={k.handleSaveRuleCopy}
                onResetRuleCopy={k.handleResetRuleCopy}
                guideForm={k.guideForm}
                setGuideForm={k.setGuideForm}
                savingGuideConfig={k.savingGuideConfig}
                onSaveGuideConfig={k.handleSaveGuideConfig}
                guideSlots={k.guideSlots}
                loadingGuideAssets={k.loadingGuideAssets}
                uploadingGuideSlot={k.uploadingGuideSlot}
                deletingGuideSlot={k.deletingGuideSlot}
                togglingGuideSlot={k.togglingGuideSlot}
                onUploadGuideAsset={k.handleUploadGuideAsset}
                onDeleteGuideAsset={k.handleDeleteGuideAsset}
                onToggleGuideSlotVisibility={k.handleToggleGuideSlotVisibility}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
