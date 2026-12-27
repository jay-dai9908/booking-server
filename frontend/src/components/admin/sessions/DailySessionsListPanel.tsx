import { CheckCircle2, Trash2, XCircle } from 'lucide-react';
import type { SessionItemDto } from '../../../api/sessions';

interface DailySessionsListPanelProps {
  listDate: string;
  onChangeListDate: (date: string) => void;
  sessions: SessionItemDto[];
  isLoading: boolean;
  allowUnlimited: boolean;
  onToggleUnlimited: () => void;
  onDeleteSession: (id: number) => void;
  onDeleteAllForDate: () => void;
}

export function DailySessionsListPanel({
  listDate,
  onChangeListDate,
  sessions,
  isLoading,
  allowUnlimited,
  onToggleUnlimited,
  onDeleteSession,
  onDeleteAllForDate
}: DailySessionsListPanelProps) {
  return (
    <div className="xl:col-span-2 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between bg-white p-4 rounded-2xl shadow-sm border border-gray-200 gap-4">
        <div className="flex items-center gap-3">
          <h2 className="font-bold text-gray-900 text-base">時段列表</h2>
          <span className="text-xs bg-[#FAF4EB] text-[#8B5B43] border border-[#E8DEC8] px-2.5 py-1 rounded-full font-bold">
            {listDate}
          </span>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <label className="flex items-center cursor-pointer">
            <div className="relative">
              <input type="checkbox" className="sr-only" checked={allowUnlimited} onChange={onToggleUnlimited} disabled={isLoading} />
              <div className={`block w-10 h-6 rounded-full transition-colors ${allowUnlimited ? 'bg-sg-brown' : 'bg-gray-300'}`}></div>
              <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${allowUnlimited ? 'transform translate-x-4' : ''}`}></div>
            </div>
            <div className="ml-2.5 text-xs font-semibold text-gray-700">開放不限時</div>
          </label>

          <div className="h-5 w-px bg-gray-200 hidden sm:block"></div>

          <input
            type="date"
            value={listDate}
            onChange={(e) => onChangeListDate(e.target.value)}
            className="px-3 py-1.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-gray-900 focus:outline-none text-xs font-medium text-gray-700 bg-gray-50"
          />

          <button
            type="button"
            onClick={onDeleteAllForDate}
            disabled={sessions.length === 0}
            className={`p-2 rounded-xl border transition-colors flex items-center justify-center ${
              sessions.length === 0
                ? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed'
                : 'bg-white border-red-200 text-red-500 hover:bg-red-50 hover:border-red-300 shadow-2xs'
            }`}
            title="刪除當日所有未被預約時段"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex justify-center">
            <div className="w-8 h-8 border-4 border-gray-200 border-t-gray-800 rounded-full animate-spin" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            {listDate} 尚無任何時段，可透過左側月曆勾選並快速新增
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left whitespace-nowrap">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-sm border-b border-gray-200">
                    <th className="px-6 py-4 font-medium">時段</th>
                    <th className="px-6 py-4 font-medium">可預約</th>
                    <th className="px-6 py-4 font-medium">剩餘</th>
                    <th className="px-6 py-4 font-medium">狀態</th>
                    <th className="px-6 py-4 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sessions.map((s) => {
                    const isClosed = Boolean(s.closed_at);
                    const isFull = s.remaining_capacity === 0;
                    return (
                      <tr key={s.id} className={`transition-colors group ${isClosed ? 'bg-gray-50/70 text-gray-400' : 'hover:bg-gray-50'}`}>
                        <td className="px-6 py-4 font-semibold text-gray-800">{s.start_time} - {s.end_time}</td>
                        <td className="px-6 py-4 text-gray-500">{s.max_capacity} 人</td>
                        <td className="px-6 py-4">
                          <span className={`font-bold ${isClosed || isFull ? 'text-gray-300' : 'text-gray-900'}`}>
                            {s.remaining_capacity}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {isClosed ? (
                            <span className="inline-flex items-center gap-1.5 text-gray-500 text-xs font-bold bg-gray-100 px-2 py-0.5 rounded-lg">
                              已關閉
                            </span>
                          ) : isFull ? (
                            <span className="inline-flex items-center gap-1.5 text-gray-400 text-sm">
                              <XCircle className="w-4 h-4" />已額滿
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-gray-900 text-sm font-medium">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />開放中
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            disabled={isClosed}
                            onClick={() => onDeleteSession(s.id)}
                            className="text-gray-400 hover:text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none p-2 rounded-lg transition-colors"
                            title={isClosed ? '已關閉' : '刪除時段'}
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-gray-100">
              {sessions.map((s) => {
                const isClosed = Boolean(s.closed_at);
                const isFull = s.remaining_capacity === 0;
                return (
                  <div key={s.id} className={`p-4 flex items-center justify-between gap-3 ${isClosed ? 'bg-gray-50/70 opacity-75' : ''}`}>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-900 text-sm">{s.start_time} - {s.end_time}</span>
                        {isClosed ? (
                          <span className="inline-flex items-center gap-1 text-gray-500 text-xs font-bold bg-gray-100 px-2 py-0.5 rounded-lg">
                            已關閉
                          </span>
                        ) : isFull ? (
                          <span className="inline-flex items-center gap-1 text-gray-400 text-xs">
                            <XCircle className="w-3.5 h-3.5" /> 已額滿
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> 開放中
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        剩餘 <strong className={`font-bold ${isFull ? 'text-gray-400' : 'text-gray-900'}`}>{s.remaining_capacity}</strong> / 可預約 {s.max_capacity} 人
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isClosed}
                      onClick={() => onDeleteSession(s.id)}
                      className="text-gray-400 hover:text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none p-2.5 rounded-xl transition-colors shrink-0"
                      title={isClosed ? '已關閉' : '刪除時段'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
