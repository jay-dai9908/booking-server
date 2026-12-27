import type { PrintJobDto } from '../../../api/accounting';
import { isPrintGloballyEnabled, printJobOnThisDevice } from '../../../utils/sunmiPrinter';

export interface PrintJobsTabProps {
  printJobs: PrintJobDto[];
  loadingPrintJobs: boolean;
  onMarkPrinted: (job: PrintJobDto) => void;
  onRetryPrintJob: (job: PrintJobDto) => void;
  showToast: (msg: string) => void;
}

export default function PrintJobsTab({
  printJobs,
  loadingPrintJobs,
  onMarkPrinted,
  onRetryPrintJob,
  showToast
}: PrintJobsTabProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-sg-line overflow-hidden shadow-xs">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="bg-sg-paper/80 border-b border-sg-line text-[12px] text-sg-muted">
              <th className="py-2.5 px-3 font-semibold">編號</th>
              <th className="py-2.5 px-3 font-semibold">標題</th>
              <th className="py-2.5 px-3 font-semibold">來源裝置</th>
              <th className="py-2.5 px-3 font-semibold">狀態</th>
              <th className="py-2.5 px-3 font-semibold">送出時間</th>
              <th className="py-2.5 px-3 font-semibold text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sg-line">
            {loadingPrintJobs ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-sg-muted">載入列印紀錄中...</td>
              </tr>
            ) : printJobs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-sg-muted">尚無列印工作紀錄</td>
              </tr>
            ) : (
              printJobs.map((job) => {
                const timeStr = new Date(job.created_at).toLocaleTimeString('zh-TW', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                  timeZone: 'Asia/Taipei'
                });

                const isExpiredClaimed = job.status === 'claimed' && (
                  job.lease_until ? new Date() > new Date(job.lease_until) :
                  (job.claimed_at ? (new Date().getTime() - new Date(job.claimed_at).getTime() > 60000) : true)
                );

                return (
                  <tr key={job.id} className="hover:bg-sg-paper/30 transition">
                    <td className="py-3 px-3 font-mono font-bold text-sg-ink text-[12px]">#{job.job_no || job.id}</td>
                    <td className="py-3 px-3 font-bold text-sg-ink text-[13px]">{job.title || job.type}</td>
                    <td className="py-3 px-3 text-[12px] text-sg-muted">{job.requested_device || job.source_device || '門市端'}</td>
                    <td className="py-3 px-3">
                      {isExpiredClaimed ? (
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          沒有回報
                        </span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          job.status === 'printed' || job.status === 'succeeded' ? 'bg-sg-sage-soft text-sg-sage-ink' :
                          job.status === 'failed' ? 'bg-sg-danger-soft text-sg-danger' :
                          job.status === 'claimed' ? 'bg-sg-honey-soft text-sg-honey' :
                          job.status === 'cancelled' ? 'bg-sg-paper text-sg-muted' :
                          'bg-sg-paper text-sg-muted'
                        }`}>
                          {(job.status === 'printed' || job.status === 'succeeded')
                            ? (String(job.printed_by || '').startsWith('local') ? '已印出（本機）' : '已印出') :
                           job.status === 'failed' ? '失敗' :
                           job.status === 'claimed' ? '列印中' :
                           job.status === 'cancelled' ? '已取消' : '排隊中'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-[12px] text-sg-muted">{timeStr}</td>
                    <td className="py-3 px-3 text-right">
                      {isPrintGloballyEnabled() ? (
                        isExpiredClaimed ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onMarkPrinted(job)}
                              className="text-sg-brown font-bold text-[12px] hover:underline"
                            >
                              標記已印
                            </button>
                            <button
                              type="button"
                              onClick={() => onRetryPrintJob(job)}
                              className="text-sg-muted font-bold text-[12px] hover:underline"
                            >
                              重印
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await printJobOnThisDevice(job);
                              showToast('已觸發本機列印');
                            }}
                            className="text-sg-brown font-bold text-[12px] hover:underline"
                          >
                            本機印
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-sg-muted">-</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-sg-muted px-1">
        ＊未收金額為依預約人數、時數與系統費率估算之應收餘額（已扣除已收訂金與套用卡券）；實際金額以結帳工作台實算為準。
      </p>
    </div>
  );
}
