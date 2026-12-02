import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import useFetch from '../../hooks/useFetch';
import { assetUrl, imgFallback } from '../../lib/api';
import { adminApi } from '../adminApi';
import { ErrorBox, Spinner, errorText } from '../ui';

// Lịch sử nhập / bán của "Kho của tôi" + tổng lời theo khoảng thời gian
const VN = 7 * 3600e3;
const today = () => new Date(Date.now() + VN).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const PRESETS = [
  ['today', 'Hôm nay', () => [today(), today()]],
  ['7', '7 ngày', () => [addDays(today(), -6), today()]],
  ['month', 'Tháng này', () => [`${today().slice(0, 8)}01`, today()]],
  ['lastMonth', 'Tháng trước', () => {
    const end = addDays(`${today().slice(0, 8)}01`, -1);
    return [`${end.slice(0, 8)}01`, end];
  }],
  ['year', 'Năm nay', () => [`${today().slice(0, 4)}-01-01`, today()]],
];
const TYPES = [
  ['', 'Tất cả'],
  ['OUT', 'Bán ra'],
  ['IN', 'Nhập vào'],
];
const TYPE_LABEL = { OUT: ['Bán', 'bg-red-50 text-red-600'], IN: ['Nhập', 'bg-emerald-50 text-emerald-700'], ADJUST: ['Sửa SL', 'bg-blue-50 text-blue-700'] };

const num = (n) => Math.round(n || 0).toLocaleString('vi-VN');
const vnd = (n) => `${n < 0 ? '-' : ''}${num(Math.abs(n || 0))}đ`;

export default function StockHistory({ flash }) {
  const [preset, setPreset] = useState('month');
  const [[from, to], setRange] = useState(() => PRESETS.find((p) => p[0] === 'month')[2]());
  const [type, setType] = useState('');
  const { data, error, loading, reload } = useFetch(() => adminApi.stock.moves({ from, to, type: type || undefined }), [from, to, type]);

  const undo = async (m) => {
    const what = m.type === 'OUT' ? `lần bán ${m.quantity} cái "${m.itemName}"` : `lần nhập ${m.quantity} cái "${m.itemName}"`;
    if (!confirm(`Hoàn tác ${what}? Số lượng trong kho sẽ được trả lại như trước.`)) return;
    try {
      await adminApi.stock.undo(m.id);
      flash('Đã hoàn tác');
      reload();
    } catch (e) {
      flash(errorText(e));
    }
  };

  const s = data?.sales;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map(([k, label, range]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setPreset(k);
              setRange(range());
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${preset === k ? 'border-red-500 bg-red-50 text-red-600' : 'border-gray-200 bg-white text-gray-700'}`}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto flex rounded-lg bg-gray-100 p-0.5">
          {TYPES.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setType(k)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${type === k ? 'bg-white shadow-sm' : 'text-gray-600'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {s && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Tiền bán được</p>
            <p className="text-lg font-bold">{vnd(s.revenue)}</p>
            <p className="text-[11px] text-gray-500">{num(s.qty)} cái</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Tiền vốn</p>
            <p className="text-lg font-bold">{vnd(s.cost)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Tiền lời</p>
            <p className={`text-lg font-bold ${s.profit < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{vnd(s.profit)}</p>
          </div>
        </div>
      )}

      {error ? (
        <div className="mt-3"><ErrorBox error={error} onRetry={reload} /></div>
      ) : !data ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <div className={`mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white ${loading ? 'opacity-60' : ''}`}>
          {!data.moves.length && <p className="py-12 text-center text-sm text-gray-400">Chưa có giao dịch trong khoảng này</p>}
          {data.moves.map((m) => {
            const [label, cls] = TYPE_LABEL[m.type] || [m.type, 'bg-gray-100'];
            const profit = m.type === 'OUT' ? (m.unitPrice - m.unitCost) * m.quantity : null;
            return (
              <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <img src={assetUrl(m.image)} onError={imgFallback} alt="" className="h-11 w-11 shrink-0 rounded-lg border border-gray-100 object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-900">{m.itemName}</p>
                  <p className="truncate text-xs text-gray-500">
                    <span className={`mr-1.5 rounded px-1.5 py-0.5 font-semibold ${cls}`}>{label}</span>
                    {new Date(m.createdAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                    {m.variant && ` · ${m.variant}`}
                    {m.note && ` · ${m.note}`}
                  </p>
                </div>
                <div className="shrink-0 text-right text-sm">
                  <p className="font-semibold tabular-nums">
                    {m.type === 'OUT' || m.quantity < 0 ? '−' : '+'}
                    {num(Math.abs(m.quantity))} × {num(m.type === 'OUT' ? m.unitPrice : m.unitCost)}
                  </p>
                  {profit != null && <p className={`text-xs font-semibold ${profit < 0 ? 'text-red-600' : 'text-emerald-600'}`}>lời {vnd(profit)}</p>}
                </div>
                {m.type !== 'ADJUST' && (
                  <button type="button" onClick={() => undo(m)} title="Hoàn tác (ghi nhầm)" className="shrink-0 rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                    <Undo2 size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
