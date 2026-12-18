import React, { useEffect, useState } from 'react';
import CustomerLayout from '../../components/customer/CustomerLayout';
import AppBar from '../../components/customer/AppBar';
import SelfServiceGuideContent from '../../components/customer/selfGuide/SelfServiceGuideContent';
import api from '../../api/axios';
import {
  buildEmptyPublicSelfGuide,
  fetchPublicSelfGuide
} from '../../utils/customer/selfGuideDefaults';

export default function SelfServiceGuidePage() {
  const [guideData, setGuideData] = useState(() => buildEmptyPublicSelfGuide());
  const [floorMapData, setFloorMapData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchPublicSelfGuide({ force: true })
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
  }, []);

  return (
    <CustomerLayout
      desktopWidth="wide"
      header={
        <AppBar
          variant="brandTwoLine"
          subtitle="半自助日進店指南"
          right={
            <span className="text-[11.5px] font-bold px-2.5 py-1 rounded-full bg-[#EAF2EC] text-[#1C4223] border border-[#8FB295] whitespace-nowrap">
              免登入公開頁
            </span>
          }
        />
      }
    >
      <div
        data-testid="self-service-guide-page"
        className="grid gap-3 text-[#1C1A18] min-w-0 max-w-full overflow-x-clip"
      >
        <SelfServiceGuideContent
          guideData={guideData}
          floorMapData={floorMapData}
          loading={loading}
          showPublicBanner
        />
      </div>
    </CustomerLayout>
  );
}
