import type { DailyRevenuePointDto } from '../../../api/accounting';
import { formatMoney } from '../../../utils/format';

export interface DailyRevenueBarChartProps {
  data?: DailyRevenuePointDto[];
  maxVal?: number;
  emptyText?: string;
}

export default function DailyRevenueBarChart({
  data = [],
  maxVal = 1000,
  emptyText = '此期間無數據'
}: DailyRevenueBarChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="py-12 text-center text-sg-muted text-[13px]">
        {emptyText}
      </div>
    );
  }
  const safeMax = maxVal > 0 ? maxVal : 1000;
  return (
    <div className="w-full overflow-x-auto py-2 no-scrollbar">
      <div className="min-w-[480px]">
        <svg viewBox="0 0 600 210" className="w-full h-52">
          <line x1="40" y1="20" x2="580" y2="20" stroke="#E5E7EB" strokeDasharray="3 3" />
          <line x1="40" y1="85" x2="580" y2="85" stroke="#E5E7EB" strokeDasharray="3 3" />
          <line x1="40" y1="150" x2="580" y2="150" stroke="#D1D5DB" />

          <text x="35" y="24" textAnchor="end" fontSize="10" fill="#9CA3AF">
            {formatMoney(safeMax)}
          </text>
          <text x="35" y="89" textAnchor="end" fontSize="10" fill="#9CA3AF">
            {formatMoney(Math.round(safeMax / 2))}
          </text>
          <text x="35" y="154" textAnchor="end" fontSize="10" fill="#9CA3AF">
            0
          </text>

          {data.map((d, idx) => {
            const totalBars = data.length;
            const availW = 520;
            const barSlotW = availW / totalBars;
            const barW = Math.max(12, Math.min(36, barSlotW * 0.65));
            const x = 50 + idx * barSlotW + (barSlotW - barW) / 2;
            const val = d.revenue ?? d.net ?? 0;
            const barH = safeMax > 0 ? Math.round((Math.max(0, val) / safeMax) * 125) : 0;
            const y = 150 - barH;

            return (
              <g key={d.date} className="group">
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(3, barH)}
                  rx="4"
                  className="fill-sg-brown hover:fill-sg-brown-hover transition-colors"
                />
                {val > 0 && (
                  <text
                    x={x + barW / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="bold"
                    fill="#4A3728"
                  >
                    {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                  </text>
                )}
                <text
                  x={x + barW / 2}
                  y="170"
                  textAnchor="middle"
                  fontSize="10"
                  fill="#6B7280"
                >
                  {d.date.slice(5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
