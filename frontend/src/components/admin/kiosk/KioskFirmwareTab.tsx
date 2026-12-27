import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import { Cpu } from 'lucide-react';
import type {
  KioskFirmwareDto,
  KioskFirmwareTargetDto,
  KioskOverviewDeviceDto,
  KioskTodayModeDto
} from '../../../api/kiosk';

interface KioskFirmwareTabProps {
  todayMode: KioskTodayModeDto | null | undefined;
  primaryDevice: KioskOverviewDeviceDto | null;
  firmwares: KioskFirmwareDto[];
  loadingFirmwares: boolean;
  fwTarget: KioskFirmwareTargetDto;
  setFwTarget: Dispatch<SetStateAction<KioskFirmwareTargetDto>>;
  savingFwTarget: boolean;
  fwFileBuffer: Uint8Array | null;
  fwFileVersion: string;
  fwFileNote: string;
  setFwFileNote: (val: string) => void;
  uploadingFw: boolean;
  fwError: string;
  onFwFileSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onUploadFirmware: () => Promise<void>;
  onApplyFwPolicy: (policy: string, targetVersion?: string) => Promise<void>;
  onDeleteFirmware: (id: number) => Promise<void>;
}

export function KioskFirmwareTab({
  todayMode,
  primaryDevice,
  firmwares,
  loadingFirmwares,
  fwTarget,
  setFwTarget,
  savingFwTarget,
  fwFileBuffer,
  fwFileVersion,
  fwFileNote,
  setFwFileNote,
  uploadingFw,
  fwError,
  onFwFileSelect,
  onUploadFirmware,
  onApplyFwPolicy,
  onDeleteFirmware
}: KioskFirmwareTabProps) {
  const targetFirmware = firmwares.find((f) => f.id === fwTarget.id);

  return (
    <section
      data-testid="kiosk-firmware-section"
      className="lg:col-span-2 bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-sg-brown" />
          韌體更新
        </h2>
        <span className="text-xs text-stone-500 font-mono">ESP32-P4 SGK1 v1</span>
      </div>

      <p className="text-xs text-stone-500">
        『立即更新』會等報到機閒置 1 分鐘才開始，期間畫面顯示『系統更新中』。更新失敗會自動退回舊版。
      </p>

      {(todayMode?.mode === 'self' || Boolean(todayMode?.is_self_service)) && (
        <div
          data-testid="kiosk-self-service-ota-warning"
          className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 font-medium"
        >
          現在是半自助時段，更新期間（約 1 到 2 分鐘）顧客無法報到
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-stone-50 rounded-xl border border-stone-200 text-xs">
        <div className="space-y-1">
          <div className="text-stone-500">機台目前韌體</div>
          <div className="font-mono text-stone-800 font-bold text-sm">{primaryDevice?.fw_version || '未知'}</div>
          <div className="text-stone-700">
            狀態：
            {fwTarget.policy === 'night'
              ? `已排定今晚 03:00 之後更新到 ${targetFirmware?.version || ''}`
              : fwTarget.policy === 'now'
                ? `已排定立即更新到 ${targetFirmware?.version || ''}`
                : primaryDevice?.status_json?.fw_state === 'downloading'
                  ? '報到機下載中'
                  : primaryDevice?.status_json?.fw_state?.startsWith('failed:') || primaryDevice?.status_json?.ota_failed
                    ? `更新失敗：${primaryDevice?.status_json?.ota_failed || primaryDevice?.status_json?.fw_state}，報到機仍在 ${primaryDevice?.fw_version || '舊版'}`
                    : primaryDevice?.fw_version && targetFirmware?.version && primaryDevice.fw_version === targetFirmware.version
                      ? `已更新到 ${primaryDevice.fw_version}，報到機回報正常`
                      : '目前無排定更新'}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-stone-600">指定更新版本：</span>
            <select
              value={fwTarget.id || ''}
              onChange={(e) => setFwTarget((t) => ({ ...t, id: e.target.value ? Number(e.target.value) : null }))}
              className="px-2 py-1 border border-stone-300 rounded font-mono text-xs"
            >
              <option value="">(請選擇版本)</option>
              {firmwares.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.version} ({f.note || '無備註'})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void onApplyFwPolicy('now')}
              disabled={!fwTarget.id || savingFwTarget}
              className="px-3 py-1.5 bg-sg-brown text-white font-bold text-xs rounded hover:opacity-95 disabled:opacity-50"
            >
              立即更新
            </button>
            <button
              type="button"
              onClick={() => void onApplyFwPolicy('night', targetFirmware?.version)}
              disabled={!fwTarget.id || savingFwTarget}
              className="px-3 py-1.5 bg-stone-800 text-white font-bold text-xs rounded hover:bg-stone-700 disabled:opacity-50"
            >
              凌晨 3 到 5 點自動更新
            </button>
            {fwTarget.policy && fwTarget.policy !== 'none' && (
              <button
                type="button"
                onClick={() => void onApplyFwPolicy('none')}
                className="px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
              >
                取消排程
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold text-stone-700">上傳新版本韌體 (.bin)</h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".bin"
            onChange={onFwFileSelect}
            className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-stone-800 file:text-white file:text-xs"
          />
          {fwFileVersion && (
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono text-xs font-semibold border border-emerald-200">
              偵測到版本：{fwFileVersion}
            </span>
          )}
          <input
            type="text"
            value={fwFileNote}
            onChange={(e) => setFwFileNote(e.target.value)}
            placeholder="版本備註（例：修正掃碼穩定度）"
            className="px-2.5 py-1 border border-stone-300 rounded text-xs min-w-[200px]"
          />
          <button
            type="button"
            onClick={() => void onUploadFirmware()}
            disabled={!fwFileBuffer || uploadingFw}
            className="px-3 py-1 bg-sg-brown text-white font-bold text-xs rounded hover:opacity-95 disabled:opacity-50"
          >
            {uploadingFw ? '上傳中...' : '上傳韌體'}
          </button>
        </div>
        {fwError && <p className="text-xs text-rose-600 font-medium">{fwError}</p>}
      </div>

      {loadingFirmwares ? (
        <div className="py-2 text-center text-xs text-stone-400">載入韌體列表中...</div>
      ) : firmwares.length === 0 ? (
        <div className="text-xs text-stone-400 text-center py-3 border border-dashed border-stone-200 rounded">
          尚未上傳任何韌體版本
        </div>
      ) : (
        <div className="border border-stone-200 rounded-lg overflow-hidden text-xs">
          <table className="w-full text-left">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="py-2 px-3">版本</th>
                <th className="py-2 px-3">檔案大小</th>
                <th className="py-2 px-3">SHA-256</th>
                <th className="py-2 px-3">備註</th>
                <th className="py-2 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 font-mono">
              {firmwares.map((fw) => {
                const isTarget = fwTarget.id === fw.id;
                return (
                  <tr key={fw.id} className={isTarget ? 'bg-amber-50/50' : 'bg-white'}>
                    <td className="py-2 px-3 font-bold text-stone-800">
                      {fw.version}
                      {isTarget && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-sans font-medium">
                          目標版本 ({fwTarget.policy})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-stone-600">{(fw.size / 1024).toFixed(1)} KB</td>
                    <td className="py-2 px-3 text-stone-500">{fw.sha256.slice(0, 10)}...</td>
                    <td className="py-2 px-3 font-sans text-stone-700">{fw.note || '—'}</td>
                    <td className="py-2 px-3 text-right font-sans space-x-2">
                      {!isTarget && (
                        <button
                          type="button"
                          onClick={() => setFwTarget((t) => ({ ...t, id: fw.id }))}
                          className="text-sg-brown hover:underline font-medium"
                        >
                          選為目標
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isTarget}
                        onClick={() => void onDeleteFirmware(fw.id)}
                        className="text-rose-600 hover:underline font-medium disabled:opacity-30"
                      >
                        刪除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
