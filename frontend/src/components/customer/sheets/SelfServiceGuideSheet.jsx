import React, { useEffect, useState } from 'react';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import SelfServiceGuideContent from '../selfGuide/SelfServiceGuideContent';
import api from '../../../api/axios';
import { ironText as buildIronText } from '../../../../../shared/selfService.js';
import {
  buildEmptyPublicSelfGuide,
  fetchPublicSelfGuide
} from '../../../utils/customer/selfGuideDefaults';

export default function SelfServiceGuideSheet({
  isOpen = false,
  onClose,
  ironText = null,
  ironMode = 'today',
  ironDate = null,
  ironTime = null,
  date = null,
  earlyMinutes = 30,
  deadlineHour = 12,
  showPaymentLine = true,
  cashOpen = false,
  ruleConfig = null
}) {
  const [guideData, setGuideData] = useState(() => buildEmptyPublicSelfGuide());
  const [floorMapData, setFloorMapData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setLoading(true);

    fetchPublicSelfGuide()
      .then((data) => {
        if (cancelled) return;
        setGuideData(data);
        if (data?.floor_map_url) {
          const reqUrl = data.floor_map_url.startsWith('/api/')
            ? data.floor_map_url.replace(/^\/api/, '')
            : data.floor_map_url;
          api
            .get(reqUrl)
            .then((res) => {
              if (!cancelled && res.data) {
                setFloorMapData(res.data);
              }
            })
            .catch(() => {});
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const resolvedIronText =
    ironText || buildIronText({ iron_mode: ironMode, iron_date: ironDate, iron_time: ironTime, date });

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="半自助日進店指南"
      size="tall"
      desktopMaxWidth="wide"
      footer={
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={onClose}
          className="w-full"
          data-testid="self-guide-sheet-close-btn"
        >
          我知道了
        </Button>
      }
    >
      <div data-testid="self-guide-sheet" className="min-w-0 max-w-full overflow-x-clip">
        <SelfServiceGuideContent
          guideData={guideData}
          floorMapData={floorMapData}
          loading={loading}
          isSheet
          dayRuleSummary={{
            ironText: resolvedIronText,
            earlyMinutes: earlyMinutes ?? 30,
            deadlineHour: deadlineHour ?? 12,
            showPaymentLine,
            cashOpen: Boolean(cashOpen),
            ruleConfig
          }}
        />
      </div>
    </BottomSheet>
  );
}
