import React, { useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { showCustomerToast } from '../Toast';
import { copyTextReliable } from '../../../utils/customer/clipboard';
import { DEFAULT_GUIDE_CONFIG } from '../../../utils/customer/selfGuideDefaults';
import CopyFallbackSheet from '../sheets/CopyFallbackSheet';
import External5fGuideSection from './External5fGuideSection';

export default function StorePracticalAccordion({
  guideConfig = DEFAULT_GUIDE_CONFIG,
  assets = {},
  ironText = ''
}) {
  const cfg = { ...DEFAULT_GUIDE_CONFIG, ...(guideConfig || {}) };
  const hasWifiPassword = Boolean(typeof cfg.wifi_password === 'string' && cfg.wifi_password.trim());
  const [copyFallbackText, setCopyFallbackText] = useState('');

  const handleCopyWifiPassword = async () => {
    if (!hasWifiPassword) return;
    const pwd = cfg.wifi_password.trim();
    const res = await copyTextReliable(pwd);
    if (res.ok) {
      showCustomerToast('已複製 Wi-Fi 密碼', { type: 'success' });
    } else {
      setCopyFallbackText(pwd);
    }
  };

  return (
    <section aria-label="店內實用小抄與取件說明" className="min-w-0 max-w-full">
      <div className="mb-2">
        <h2 className="m-0 text-[16px] font-bold text-[#1C1A18]">店內實用小抄</h2>
      </div>

      <div className="divide-y divide-[#DFDDD7]">
        <details className="sg-row-details" data-testid="practical-wifi-details">
          <summary className="py-3 flex items-center gap-2 text-[14px] font-bold text-[#1C1A18] hover:text-[#7D4226]">
            <ChevronRight className="w-4 h-4 text-[#7D4226] sg-chevron shrink-0" />
            <span>店內 Wi-Fi（有租智能板連線必看）</span>
          </summary>
          <div className="pb-3.5 pl-6 flex items-center justify-between gap-3 flex-wrap text-[13.5px] text-[#524D48]">
            <div className="grid gap-0.5 min-w-0">
              <div>
                網路名稱：
                <strong className="text-[#1C1A18] font-num">
                  {cfg.wifi_ssid || '依店內現場公告'}
                </strong>
              </div>
              <div>
                連線密碼：
                <strong className="text-[#1C1A18] font-num">
                  {hasWifiPassword ? cfg.wifi_password : '依店內現場公告'}
                </strong>
              </div>
            </div>
            {hasWifiPassword && (
              <button
                type="button"
                data-testid="copy-wifi-password-btn"
                onClick={handleCopyWifiPassword}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#C8C4BC] bg-white hover:bg-[#F6EFEA] hover:border-[#7D4226] px-3 py-1.5 min-h-[34px] text-[12.5px] font-bold text-[#5D2E18]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>複製密碼</span>
              </button>
            )}
          </div>
        </details>

        <details className="sg-row-details" data-testid="practical-iron-details">
          <summary className="py-3 flex items-center gap-2 text-[14px] font-bold text-[#1C1A18] hover:text-[#7D4226]">
            <ChevronRight className="w-4 h-4 text-[#7D4226] sg-chevron shrink-0" />
            <span>燙豆完成後怎麼取件？</span>
          </summary>
          <div className="pb-3.5 pl-6 text-[13.5px] text-[#524D48] leading-relaxed grid gap-1.5">
            {ironText ? <div className="font-semibold text-[#1C1A18]">{ironText}。</div> : null}
            <div>{cfg.iron_pickup_note || DEFAULT_GUIDE_CONFIG.iron_pickup_note}</div>
          </div>
        </details>

        {cfg.external_5f_guide_enabled !== false && (
          <details className="sg-row-details" data-testid="practical-5f-details">
            <summary className="py-3 flex items-center gap-2 text-[14px] font-bold text-[#1C1A18] hover:text-[#7D4226]">
              <ChevronRight className="w-4 h-4 text-[#7D4226] sg-chevron shrink-0" />
              <span>洗手間、垃圾桶（5F 外部路線圖）與飲食規定</span>
            </summary>
            <div className="pb-3.5 pl-6">
              <External5fGuideSection
                assets={assets}
                foodRule={cfg.food_rule}
                hiddenSlots={Array.isArray(cfg.hidden_slots) ? cfg.hidden_slots : []}
              />
            </div>
          </details>
        )}
      </div>
      <CopyFallbackSheet
        isOpen={Boolean(copyFallbackText)}
        onClose={() => setCopyFallbackText('')}
        title="複製 Wi-Fi 密碼"
        text={copyFallbackText}
      />
    </section>
  );
}
