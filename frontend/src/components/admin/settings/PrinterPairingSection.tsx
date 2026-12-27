import { Printer } from 'lucide-react';
import ConfirmPanel from '../ConfirmPanel';
import type { PrintStationDto } from '../../../api/settings';
import type { ConfirmDisablePrintState, SettingsFieldErrors } from './settingsTypes';

interface PrinterPairingSectionProps {
  canSettings: boolean;
  saving: boolean;
  fieldErrors: SettingsFieldErrors;
  printEnabled: boolean;
  autoPrintReceipt: boolean;
  onChangeAutoPrintReceipt: (val: boolean) => void;
  autoPrintSummary: boolean;
  onChangeAutoPrintSummary: (val: boolean) => void;
  receiptFooterText: string;
  onChangeReceiptFooterText: (val: string) => void;
  printStations: PrintStationDto[];
  confirmDisablePrint: ConfirmDisablePrintState | null;
  setConfirmDisablePrint: (val: ConfirmDisablePrintState | null) => void;
  unpairingStation: PrintStationDto | null;
  setUnpairingStation: (st: PrintStationDto | null) => void;
  renamingStation: PrintStationDto | null;
  setRenamingStation: (st: PrintStationDto | null) => void;
  renameInput: string;
  setRenameInput: (val: string) => void;
  onTogglePrintEnabled: (checked: boolean) => Promise<void>;
  onConfirmDisablePrintWithCancel: () => Promise<void>;
  onRenameStation: (st: PrintStationDto) => void;
  onSaveRename: () => Promise<void>;
  onToggleStationAccepting: (st: PrintStationDto) => Promise<void>;
  onTestStationPrint: (st: PrintStationDto) => Promise<void>;
  onConfirmUnpairStation: () => Promise<void>;
  onSaveAll: () => Promise<void>;
}

export function PrinterPairingSection({
  canSettings,
  saving,
  fieldErrors,
  printEnabled,
  autoPrintReceipt,
  onChangeAutoPrintReceipt,
  autoPrintSummary,
  onChangeAutoPrintSummary,
  receiptFooterText,
  onChangeReceiptFooterText,
  printStations,
  confirmDisablePrint,
  setConfirmDisablePrint,
  unpairingStation,
  setUnpairingStation,
  renamingStation,
  setRenamingStation,
  renameInput,
  setRenameInput,
  onTogglePrintEnabled,
  onConfirmDisablePrintWithCancel,
  onRenameStation,
  onSaveRename,
  onToggleStationAccepting,
  onTestStationPrint,
  onConfirmUnpairStation,
  onSaveAll
}: PrinterPairingSectionProps) {
  return (
    <>
      <fieldset
        id="sec-print"
        disabled={!canSettings}
        className={`scroll-mt-24 bg-white rounded-3xl border border-gray-200 shadow-xs overflow-hidden ${!canSettings ? 'opacity-65' : ''}`}
      >
        <div className="p-5 sm:p-6 bg-[#FAF7F2] border-b border-gray-200">
          <div className="flex items-center gap-2 text-[#8B5B43] font-bold text-base mb-1">
            <Printer className="w-5 h-5" />
            <h2>列印與商米列印站設定</h2>
          </div>
          <p className="text-xs text-gray-500">
            管理結帳自動出單行為、收據頁尾自訂文字與店內配對之商米列印站。
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] flex items-center justify-between">
            <div>
              <span className="text-sm font-bold text-[#3E332B] block">啟用列印</span>
              <span className="text-xs text-[#6D5D52]">關閉後，結帳不會出單，商米和這台裝置都不會列印</span>
            </div>
            <input
              type="checkbox"
              data-testid="toggle-print-enabled"
              checked={printEnabled}
              onChange={(e) => void onTogglePrintEnabled(e.target.checked)}
              className="w-5 h-5 rounded text-[#8B5B43] focus:ring-[#8B5B43] cursor-pointer"
            />
          </div>

          <div className={`space-y-6 transition-opacity ${!printEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] flex items-center justify-between">
                <div>
                  <span className="text-sm font-bold text-[#3E332B] block">完成結帳就列印</span>
                  <span className="text-xs text-[#6D5D52]">門市收款完成後自動派送收據列印工作</span>
                </div>
                <input
                  type="checkbox"
                  disabled={!printEnabled}
                  checked={autoPrintReceipt}
                  onChange={(e) => onChangeAutoPrintReceipt(e.target.checked)}
                  className="w-5 h-5 rounded text-[#8B5B43] focus:ring-[#8B5B43]"
                />
              </div>

              <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#E8DEC8] flex items-center justify-between">
                <div>
                  <span className="text-sm font-bold text-[#3E332B] block">整組結清時自動印整單總表</span>
                  <span className="text-xs text-[#6D5D52]">若分多人付款，結清時自動多印一張總表</span>
                </div>
                <input
                  type="checkbox"
                  disabled={!printEnabled}
                  checked={autoPrintSummary}
                  onChange={(e) => onChangeAutoPrintSummary(e.target.checked)}
                  className="w-5 h-5 rounded text-[#8B5B43] focus:ring-[#8B5B43]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">收據底部文字</label>
              <input
                type="text"
                data-testid="receipt-footer-input"
                disabled={!printEnabled}
                value={receiptFooterText}
                onChange={(e) => onChangeReceiptFooterText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm disabled:bg-gray-100"
                placeholder="預設：謝謝光臨，作品記得帶回家"
              />
              {fieldErrors.receipt_footer_text && (
                <p className="text-xs text-red-600 font-bold mt-1" data-testid="error-receipt_footer_text">{fieldErrors.receipt_footer_text}</p>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-gray-200">
              <span className="text-xs font-bold text-gray-700 block">已配對的商米列印站</span>
              {printStations.length === 0 ? (
                <div className="p-4 rounded-2xl bg-gray-50 text-center text-xs text-gray-400">
                  目前尚未配對任何商米列印站
                </div>
              ) : (
                <div className="space-y-3">
                  {printStations.map((st) => {
                    const isOnline = Boolean(st.last_seen_at && Date.now() - new Date(st.last_seen_at).getTime() <= 75000);
                    const lastSeen = st.last_seen_at
                      ? new Date(st.last_seen_at).toLocaleTimeString('zh-TW', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                          timeZone: 'Asia/Taipei'
                        })
                      : '從未';
                    const isAccepting = st.accepting !== false;

                    return (
                      <div
                        key={st.id}
                        data-testid={`station-card-${st.id}`}
                        className="p-4 rounded-2xl border border-gray-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-gray-800 flex items-center gap-2 flex-wrap">
                            <Printer className="w-4 h-4 text-[#8B5B43]" />
                            <span>{st.name} · {isOnline ? '在線' : '離線'} · 最後回報 {lastSeen}</span>
                            {st.is_default && (
                              <span className="text-[12px] bg-[#FAF7F2] text-[#8B5B43] font-bold px-1.5 py-0.5 rounded border border-[#E8DEC8]">預設</span>
                            )}
                            {!isAccepting && (
                              <span className="text-[12px] bg-amber-50 text-amber-700 font-bold px-1.5 py-0.5 rounded border border-amber-200">暫停接單中</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          <button type="button" onClick={() => onRenameStation(st)} className="px-2.5 py-1 text-xs font-bold text-[#8B5B43] bg-[#FAF7F2] hover:bg-[#E8DEC8]/50 border border-[#E8DEC8] rounded-lg transition">改名</button>
                          <button
                            type="button"
                            disabled={!printEnabled}
                            onClick={() => void onToggleStationAccepting(st)}
                            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition ${
                              isAccepting ? 'text-gray-700 bg-white hover:bg-gray-50 border-gray-200' : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                            }`}
                          >
                            {isAccepting ? '暫停接單' : '恢復接單'}
                          </button>
                          {printEnabled && (
                            <button type="button" onClick={() => void onTestStationPrint(st)} className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg transition">
                              測試列印
                            </button>
                          )}
                          <button type="button" disabled={!printEnabled} onClick={() => setUnpairingStation(st)} className="px-2.5 py-1 text-xs font-bold text-red-600 hover:text-red-700 hover:underline transition">
                            解除配對
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-xs text-[#8B5B43] bg-[#FAF7F2] p-3 rounded-2xl border border-[#E8DEC8]">
                設定新的列印站：在商米上打開拾光 App，登入後台，進入「列印站」頁面，按「把這台設為列印站」。
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => void onSaveAll()}
                disabled={saving}
                className="px-6 py-2.5 bg-[#8B5B43] hover:bg-[#724a35] text-white font-bold rounded-xl text-xs sm:text-sm shadow-xs transition-all disabled:opacity-50"
              >
                {saving ? '儲存中...' : '儲存列印設定'}
              </button>
            </div>
          </div>
        </div>
      </fieldset>

      {confirmDisablePrint && (
        <ConfirmPanel
          isOpen={Boolean(confirmDisablePrint)}
          title="關閉啟用列印"
          message={`目前有 ${confirmDisablePrint.count} 張單還沒印，要一起取消嗎？`}
          confirmText="確認"
          cancelText="先不要"
          danger={true}
          onClose={() => setConfirmDisablePrint(null)}
          onConfirm={onConfirmDisablePrintWithCancel}
        />
      )}

      {unpairingStation && (
        <ConfirmPanel
          isOpen={Boolean(unpairingStation)}
          title="解除配對列印站"
          message={`確定要解除配對「${unpairingStation.name}」嗎？解除後該列印站將停止背景接單服務。`}
          confirmText="確認解除配對"
          danger={true}
          onClose={() => setUnpairingStation(null)}
          onConfirm={onConfirmUnpairStation}
        />
      )}

      {renamingStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl animate-fade-in">
            <h3 className="text-base font-bold text-gray-900">修改列印站名稱</h3>
            <input
              type="text"
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:border-[#8B5B43] focus:outline-none"
              placeholder="例如：櫃檯商米主機"
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRenamingStation(null)} className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-700">取消</button>
              <button type="button" onClick={() => void onSaveRename()} className="px-4 py-2 text-xs font-bold text-white bg-[#8B5B43] hover:bg-[#724a35] rounded-xl">儲存名稱</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
