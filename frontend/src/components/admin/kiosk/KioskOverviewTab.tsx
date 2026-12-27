import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { Clock, Eye, EyeOff, KeyRound, MessageCircle, Save, ShieldAlert } from 'lucide-react';
import type { KioskOverviewResponse } from '../../../api/kiosk';
import {
  formatRelativeSync,
  formatSignal,
  formatTaipeiDateTime,
  formatUptime,
  MODE_LABELS,
  type ContactFormState,
  type RulesFormState
} from './kioskFormatters';

interface KioskOverviewTabProps {
  overview: KioskOverviewResponse | null;
  rulesForm: RulesFormState;
  setRulesForm: Dispatch<SetStateAction<RulesFormState>>;
  savingRules: boolean;
  onSaveRules: (e: FormEvent<HTMLFormElement>) => Promise<void>;
  contactForm: ContactFormState;
  setContactForm: Dispatch<SetStateAction<ContactFormState>>;
  savingContact: boolean;
  onSaveContact: (e: FormEvent<HTMLFormElement>) => Promise<void>;
  newBackupCode: string;
  setNewBackupCode: (val: string) => void;
  backupCodeErr: string;
  setBackupCodeErr: (val: string) => void;
  savingBackupCode: boolean;
  revealedCode: string | null;
  revealingCode: boolean;
  onToggleRevealCode: () => Promise<void>;
  onChangeBackupCode: (e: FormEvent<HTMLFormElement>) => Promise<void>;
  newSetupPin: string;
  setNewSetupPin: (val: string) => void;
  setupPinErr: string;
  setSetupPinErr: (val: string) => void;
  savingSetupPin: boolean;
  onChangeSetupPin: (e: FormEvent<HTMLFormElement>) => Promise<void>;
}

export function KioskOverviewTab({
  overview,
  rulesForm,
  setRulesForm,
  savingRules,
  onSaveRules,
  contactForm,
  setContactForm,
  savingContact,
  onSaveContact,
  newBackupCode,
  setNewBackupCode,
  backupCodeErr,
  setBackupCodeErr,
  savingBackupCode,
  revealedCode,
  revealingCode,
  onToggleRevealCode,
  onChangeBackupCode,
  newSetupPin,
  setNewSetupPin,
  setupPinErr,
  setSetupPinErr,
  savingSetupPin,
  onChangeSetupPin
}: KioskOverviewTabProps) {
  const devices = overview?.devices || [];
  const primaryDevice = devices.find((d) => d.is_active) || devices[0] || null;
  const backupStatus = overview?.backup_code_status;
  const todayMode = overview?.today_mode;
  const pairOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001';

  return (
    <>
      <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-stone-800">門口報到機</h2>
          {primaryDevice ? (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                primaryDevice.online
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-stone-100 text-stone-600 border-stone-300'
              }`}
            >
              {primaryDevice.online ? '上線' : '離線'}
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              尚未配對
            </span>
          )}
        </div>

        {!primaryDevice ? (
          <div className="space-y-2 text-sm text-stone-600 bg-stone-50 border border-stone-200 rounded-lg p-3.5">
            <p className="font-semibold text-stone-800">尚未配對任何報到機，請依以下步驟完成配對：</p>
            <ol className="list-decimal list-inside space-y-1 text-xs leading-relaxed">
              <li>
                在伺服器終端機執行：
                <code className="block mt-1 p-2 rounded bg-stone-900 text-stone-100 font-mono text-[11px] break-all">
                  {`node backend/scripts/kiosk-pair.mjs --name "門口報到機" --url ${pairOrigin}`}
                </code>
              </li>
              <li>報到機進入設定模式後，掃描終端機顯示的配對 QR 條碼即完成加密配對。</li>
            </ol>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-sm">
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">上次同步</div>
                <div className="font-semibold text-stone-800 mt-0.5">{formatRelativeSync(primaryDevice.last_seen_at)}</div>
              </div>
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">韌體版本</div>
                <div className="font-semibold text-stone-800 mt-0.5 font-mono text-xs">{primaryDevice.fw_version || '—'}</div>
              </div>
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">Wi-Fi 訊號</div>
                <div className="font-semibold text-stone-800 mt-0.5">{formatSignal(primaryDevice.rssi)}</div>
              </div>
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">已開機</div>
                <div className="font-semibold text-stone-800 mt-0.5">{formatUptime(primaryDevice.uptime_s)}</div>
              </div>
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">掃碼頭</div>
                <div className="font-semibold text-stone-800 mt-0.5">
                  {primaryDevice.scanner_ok === true ? '正常' : primaryDevice.scanner_ok === false ? '異常' : '未知'}
                </div>
              </div>
              <div className="bg-stone-50 rounded-lg p-2.5 border border-stone-100">
                <div className="text-xs text-stone-500">今日模式</div>
                <div className="font-semibold text-stone-800 mt-0.5">{(todayMode?.mode && MODE_LABELS[todayMode.mode]) || '—'}</div>
              </div>
            </div>
            {primaryDevice.reset_reason && (
              <p className="text-xs text-stone-500">
                裝置：{primaryDevice.name} · 上次重開機原因：<span className="font-mono">{primaryDevice.reset_reason}</span>
              </p>
            )}
            <p className="text-xs text-stone-500 pt-1">
              超過 10 分鐘沒同步會顯示『離線』，並用 LINE 通知管理員。
            </p>
          </>
        )}
      </section>

      <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-sg-brown" />
          <h2 className="text-base font-bold text-stone-800">進場規則</h2>
        </div>
        <form onSubmit={(e) => void onSaveRules(e)} className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span>最早提前</span>
            <input
              type="number"
              min={0}
              max={120}
              value={rulesForm.early_minutes}
              onChange={(e) => setRulesForm((f) => ({ ...f, early_minutes: e.target.value }))}
              className="w-20 px-2.5 py-1.5 border border-stone-300 rounded-lg text-center font-mono"
            />
            <span>分鐘進場</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span>打烊後</span>
            <input
              type="number"
              min={0}
              max={240}
              value={rulesForm.after_close_minutes}
              onChange={(e) => setRulesForm((f) => ({ ...f, after_close_minutes: e.target.value }))}
              className="w-20 px-2.5 py-1.5 border border-stone-300 rounded-lg text-center font-mono"
            />
            <span>分鐘內仍可進門</span>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span>付款期限：前一日</span>
              <input
                type="number"
                min={0}
                max={24}
                data-testid="kiosk-prepay-deadline-hour-input"
                value={rulesForm.prepay_deadline_hour}
                onChange={(e) => setRulesForm((f) => ({ ...f, prepay_deadline_hour: e.target.value }))}
                className="w-20 px-2.5 py-1.5 border border-stone-300 rounded-lg text-center font-mono"
              />
              <span>{Number(rulesForm.prepay_deadline_hour) === 24 ? '（23:59 前）' : ':00'}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { val: 12, label: '12:00' },
                  { val: 18, label: '18:00' },
                  { val: 22, label: '22:00' },
                  { val: 24, label: '24（23:59前）' }
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    data-testid={`kiosk-deadline-quick-${opt.val}`}
                    onClick={() => setRulesForm((f) => ({ ...f, prepay_deadline_hour: opt.val }))}
                    className={`px-2 py-1 rounded-md border text-xs font-medium transition ${
                      Number(rulesForm.prepay_deadline_hour) === opt.val
                        ? 'bg-sg-brown text-white border-sg-brown'
                        : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-stone-500">12＝前一日中午 12:00；24＝前一日晚上 12:00（23:59 前）</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span>同一位會員最多同時</span>
            <input
              type="number"
              min={1}
              max={10}
              value={rulesForm.max_unpaid_self_bookings}
              onChange={(e) => setRulesForm((f) => ({ ...f, max_unpaid_self_bookings: e.target.value }))}
              className="w-20 px-2.5 py-1.5 border border-stone-300 rounded-lg text-center font-mono"
            />
            <span>筆待付款的預約</span>
          </div>
          <div className="pt-1">
            <button
              type="submit"
              disabled={savingRules}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sg-brown text-white text-sm font-medium hover:opacity-95 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingRules ? '儲存中...' : '儲存'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-sg-brown" />
            備用開門密碼
          </h2>
          {backupStatus?.is_set && (
            <button
              type="button"
              onClick={() => void onToggleRevealCode()}
              disabled={revealingCode}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-300 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              {revealedCode !== null ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {revealedCode !== null ? '隱藏' : '顯示'}
            </button>
          )}
        </div>

        {backupStatus?.is_set && (
          <div className="text-sm font-mono tracking-wider px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-stone-800">
            目前密碼：{revealedCode !== null ? revealedCode : '••••••••••'}
          </div>
        )}

        {!backupStatus?.is_set ? (
          overview?.has_self_service_in_7_days ? (
            <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-sm font-medium">
              還沒設定備用開門密碼（未來 7 天內有半自助日，請盡快設定）
            </div>
          ) : (
            <div className="px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-stone-600 text-sm">
              尚未設定備用開門密碼
            </div>
          )
        ) : (backupStatus.used_count_since_set ?? 0) > 0 ? (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 text-sm font-semibold">
            {formatTaipeiDateTime(backupStatus.last_used_at, true)} 用過 {backupStatus.used_count_since_set} 次，請換一組新的
          </div>
        ) : backupStatus.synced ? (
          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
            報到機已在 {formatTaipeiDateTime(backupStatus.synced_at, false)} 同步新密碼，還沒被使用過
          </div>
        ) : (
          <div className="px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-sm font-medium">
            新密碼已儲存，等報到機同步（3 分鐘內）
          </div>
        )}

        <form onSubmit={(e) => void onChangeBackupCode(e)} className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={newBackupCode}
              onChange={(e) => { setNewBackupCode(e.target.value); setBackupCodeErr(''); }}
              placeholder="輸入 10 碼數字（不能 09 開頭）"
              className="flex-1 min-w-[200px] px-3 py-2 border border-stone-300 rounded-lg text-sm font-mono"
            />
            <button
              type="submit"
              disabled={savingBackupCode}
              className="px-4 py-2 rounded-lg bg-sg-brown text-white text-sm font-medium hover:opacity-95 disabled:opacity-50"
            >
              {savingBackupCode ? '更換中...' : '更換'}
            </button>
          </div>
          {backupCodeErr && <p className="text-xs text-rose-600 font-medium">{backupCodeErr}</p>}
        </form>

        <p className="text-xs text-stone-500">
          在報到機的電話鍵盤輸入這組數字就會開門，報到機斷線時也能用。每次使用都會記在進出紀錄。
        </p>
      </section>

      <div className="space-y-4">
        <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sg-brown" />
            設定模式密碼
          </h2>
          <form onSubmit={(e) => void onChangeSetupPin(e)} className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={newSetupPin}
                onChange={(e) => { setNewSetupPin(e.target.value); setSetupPinErr(''); }}
                placeholder={overview?.setup_pin_status?.is_set ? '已設定（輸入新 6 碼數字更換）' : '輸入 6 碼數字'}
                className="flex-1 min-w-[180px] px-3 py-2 border border-stone-300 rounded-lg text-sm font-mono"
              />
              <button
                type="submit"
                disabled={savingSetupPin}
                className="px-4 py-2 rounded-lg bg-stone-800 text-white text-sm font-medium hover:bg-stone-700 disabled:opacity-50"
              >
                {savingSetupPin ? '儲存中...' : '儲存'}
              </button>
            </div>
            {setupPinErr && <p className="text-xs text-rose-600 font-medium">{setupPinErr}</p>}
          </form>
          <p className="text-xs text-stone-500">在報到機長按左上角 3 秒後輸入。</p>
        </section>

        <section className="bg-white border border-stone-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-bold text-stone-800 flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-sg-brown" />
            客服資訊
          </h2>
          <form onSubmit={(e) => void onSaveContact(e)} className="space-y-2.5 text-sm">
            <div>
              <label className="block text-xs text-stone-500 mb-1">LINE 連結</label>
              <input
                type="url"
                value={contactForm.line_url}
                onChange={(e) => setContactForm((c) => ({ ...c, line_url: e.target.value }))}
                placeholder="https://lin.ee/..."
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-500 mb-1">LINE ID</label>
              <input
                type="text"
                value={contactForm.line_id}
                onChange={(e) => setContactForm((c) => ({ ...c, line_id: e.target.value }))}
                placeholder="@example"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
              />
            </div>
            <p className="text-xs text-stone-500">報到機「聯絡我們」的條碼由這個連結產生，改了不用重新燒錄。</p>
            <button
              type="submit"
              disabled={savingContact}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sg-brown text-white text-sm font-medium hover:opacity-95 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingContact ? '儲存中...' : '儲存'}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
