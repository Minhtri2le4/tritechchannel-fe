import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Download, History, PackagePlus, Pencil, Search } from 'lucide-react';
import useFetch from '../../hooks/useFetch';
import { assetUrl, imgFallback } from '../../lib/api';
import { adminApi } from '../adminApi';
import { compactVnd } from '../charts';
import { Button, Card, ErrorBox, Field, Input, Modal, MoneyInput, Select, Spinner, errorText } from '../ui';

// Quản lý kho: tồn kho từng phiên bản / phân loại, giá nhập, giá bán, lãi mỗi sản phẩm,
// vốn đang nằm trong kho và lời lãi theo khoảng thời gian. Nhập hàng tính lại giá nhập bình quân.

const VN = 7 * 3600e3;
const today = () => new Date(Date.now() + VN).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const PRESETS = [
  ['today', 'Hôm nay', () => [today(), today()]],
  ['7', '7 ngày', () => [addDays(today(), -6), today()]],
  ['30', '30 ngày', () => [addDays(today(), -29), today()]],
  ['month', 'Tháng này', () => [`${today().slice(0, 8)}01`, today()]],
  ['year', 'Năm nay', () => [`${today().slice(0, 4)}-01-01`, today()]],
];

const num = (n) => Math.round(n || 0).toLocaleString('vi-VN');
const vnd = (n) => `${n < 0 ? '-' : ''}₫${num(Math.abs(n || 0))}`;
const pct = (n) => `${(n || 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const LOW = 2;

const FILTERS = [
  ['all', 'Tất cả', () => true],
  ['low', `Sắp hết (≤${LOW})`, (r) => r.stock > 0 && r.stock <= LOW],
  ['out', 'Hết hàng', (r) => r.stock <= 0],
  ['nocost', 'Chưa có giá nhập', (r) => r.cost == null],
  ['loss', 'Bán lỗ', (r) => r.cost != null && r.price < r.cost],
];
const SORTS = [
  ['default', 'Mới thêm'],
  ['stockValue', 'Vốn tồn kho nhiều nhất'],
  ['stockAsc', 'Tồn ít nhất'],
  ['stockDesc', 'Tồn nhiều nhất'],
  ['margin', 'Lãi % cao nhất'],
  ['marginAsc', 'Lãi % thấp nhất'],
  ['sold', 'Bán chạy trong kỳ'],
  ['profit', 'Lãi nhiều nhất trong kỳ'],
];

const unitProfit = (r) => (r.cost == null ? null : r.price - r.cost);
const margin = (r) => (r.cost == null || !r.price ? null : ((r.price - r.cost) / r.price) * 100);
const stockValue = (r) => (r.cost == null ? 0 : Math.max(r.stock, 0) * r.cost);
const SORT_FN = {
  stockValue: (a, b) => stockValue(b) - stockValue(a),
  stockAsc: (a, b) => a.stock - b.stock,
  stockDesc: (a, b) => b.stock - a.stock,
  margin: (a, b) => (margin(b) ?? -1e9) - (margin(a) ?? -1e9),
  marginAsc: (a, b) => (margin(a) ?? 1e9) - (margin(b) ?? 1e9),
  sold: (a, b) => b.soldQty - a.soldQty,
  profit: (a, b) => (b.soldProfit ?? -1e15) - (a.soldProfit ?? -1e15),
};

const target = (r) => ({ productId: r.productId, variantId: r.variantId || null, color: r.color || null });

function Stat({ label, value, sub, tone, tip }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4" title={tip}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${tone || 'text-gray-900'}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

// Ô sửa nhanh: bấm vào số -> ô nhập, Enter / bấm ra ngoài để lưu, Esc để huỷ
function InlineEdit({ value, money, placeholder, onSave, children }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value);
  const [busy, setBusy] = useState(false);
  const start = () => {
    setVal(value);
    setEditing(true);
  };
  const save = async () => {
    if (busy) return;
    if (val === value || (val === '' && value == null)) return setEditing(false);
    setBusy(true);
    const okSave = await onSave(val === '' ? null : val);
    setBusy(false);
    if (okSave) setEditing(false);
  };
  const keys = (e) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') setEditing(false);
  };
  if (!editing) {
    return (
      <button type="button" onClick={start} className="group inline-flex items-center gap-1 rounded px-1 py-0.5 text-right hover:bg-amber-50" title="Bấm để sửa">
        {children}
        <Pencil size={12} className="text-gray-300 group-hover:text-amber-600" />
      </button>
    );
  }
  return money ? (
    <MoneyInput autoFocus value={val} onChange={setVal} onBlur={save} onKeyDown={keys} placeholder={placeholder} disabled={busy} className="w-32 py-1 text-right text-sm" />
  ) : (
    <Input
      autoFocus
      inputMode="numeric"
      value={val ?? ''}
      onChange={(e) => setVal(e.target.value.replace(/\D/g, '') === '' ? '' : Number(e.target.value.replace(/\D/g, '')))}
      onBlur={save}
      onKeyDown={keys}
      disabled={busy}
      className="w-20 py-1 text-right text-sm"
    />
  );
}

function ReceiveModal({ row, onClose, onDone }) {
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState(row?.cost ?? null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!row) return null;
  const q = Number(qty) || 0;
  const oldStock = Math.max(row.stock, 0);
  const avg = cost == null ? row.cost : row.cost == null || !oldStock ? cost : Math.round((oldStock * row.cost + q * cost) / (oldStock + q || 1));
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      await adminApi.inventory.receive({ ...target(row), quantity: q, unitCost: cost, note: note || null });
      onDone(`Đã nhập ${q} cái – tồn mới ${row.stock + q}`);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="Nhập thêm hàng"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Huỷ</Button>
          <Button loading={busy} disabled={q < 1} onClick={submit}>
            <PackagePlus size={16} /> Nhập kho
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm font-semibold text-gray-900">
        {row.productName}
        {row.label && <span className="ml-1 font-normal text-gray-500">· {row.label}</span>}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Số lượng nhập" required>
          <Input autoFocus inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} placeholder="VD: 10" />
        </Field>
        <Field label="Giá nhập lô này (1 cái)">
          <MoneyInput value={cost} onChange={setCost} placeholder="VD: 250.000" />
        </Field>
      </div>
      <Field label="Ghi chú" className="mt-3">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nhà cung cấp, số hoá đơn…" maxLength={255} />
      </Field>
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-gray-50 p-3 text-sm">
        <span className="text-gray-500">Tồn kho</span>
        <span className="text-right font-semibold">{num(row.stock)} → {num(row.stock + q)}</span>
        <span className="text-gray-500">Giá nhập bình quân</span>
        <span className="text-right font-semibold">{row.cost == null ? '—' : vnd(row.cost)} → {avg == null ? '—' : vnd(avg)}</span>
        {avg != null && (
          <>
            <span className="text-gray-500">Lãi mỗi cái (giá bán {vnd(row.price)})</span>
            <span className={`text-right font-semibold ${row.price - avg < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{vnd(row.price - avg)}</span>
          </>
        )}
      </div>
      <p className="mt-2 text-xs text-gray-500">Giá nhập mới = bình quân giữa hàng còn trong kho và lô vừa nhập, để tính lãi chính xác.</p>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

export default function InventoryPage() {
  const [preset, setPreset] = useState('30');
  const [[from, to], setRange] = useState(() => PRESETS.find((p) => p[0] === '30')[2]());
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('default');
  const [search, setSearch] = useState('');
  const [receiving, setReceiving] = useState(null);
  const [toast, setToast] = useState('');
  const [showLogs, setShowLogs] = useState(false);
  const { data, loading, error, reload } = useFetch(() => adminApi.inventory.get(from, to), [from, to]);

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };
  const save = async (row, body) => {
    try {
      await adminApi.inventory.update({ ...target(row), ...body });
      reload();
      return true;
    } catch (e) {
      flash(errorText(e));
      return false;
    }
  };

  const rows = useMemo(() => data?.rows || [], [data]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , fn]) => [k, rows.filter(fn).length])), [rows]);
  const list = useMemo(() => {
    const fn = FILTERS.find((f) => f[0] === filter)[2];
    const q = search.trim().toLowerCase();
    const out = rows.filter((r) => fn(r) && (!q || `${r.productName} ${r.label || ''} ${r.category || ''}`.toLowerCase().includes(q)));
    return SORT_FN[sort] ? [...out].sort(SORT_FN[sort]) : out;
  }, [rows, filter, search, sort]);

  const exportCsv = () => {
    const head = ['Sản phẩm', 'Phân loại', 'Danh mục', 'Tồn kho', 'Giá nhập', 'Giá bán', 'Lãi/cái', 'Lãi %', 'Vốn tồn kho', 'Đã bán (kỳ)', 'Doanh thu (kỳ)', 'Lãi (kỳ)'];
    const lines = list.map((r) => [r.productName, r.label || '', r.category || '', r.stock, r.cost ?? '', r.price, unitProfit(r) ?? '', margin(r)?.toFixed(1) ?? '', stockValue(r), r.soldQty, r.soldRevenue, r.soldProfit ?? '']);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff) + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `ton-kho_${from}_${to}.csv`;
    a.click();
  };

  const s = data?.summary;
  const sold = s?.sold;
  const soldMargin = sold?.costedRevenue > 0 ? (sold.profit / sold.costedRevenue) * 100 : null;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý kho</h1>
          <p className="text-sm text-gray-500">Tồn kho, giá nhập, giá bán và lời lãi từng sản phẩm. Bấm vào số tồn hoặc giá nhập để sửa nhanh.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowLogs(true)}>
            <History size={16} /> Lịch sử nhập kho
          </Button>
          <Button variant="outline" onClick={exportCsv} disabled={!list.length}>
            <Download size={16} /> Tải CSV
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <div className="flex justify-center py-20"><Spinner /></div>
      ) : (
        <>
          {/* Hàng hoá đang có trong kho */}
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Hàng trong kho hiện tại</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tổng tồn kho" value={`${num(s.stockQty)} cái`} sub={`${num(s.skus)} mã hàng · ${s.outOfStock} hết · ${s.lowStock} sắp hết`} />
            <Stat label="Vốn đang nằm trong kho" value={vnd(s.stockCostValue)} sub="Tồn kho × giá nhập" tip="Chỉ tính mã đã có giá nhập" />
            <Stat label="Giá trị theo giá bán" value={vnd(s.stockSaleValue)} sub="Tồn kho × giá bán" />
            <Stat
              label="Lãi dự kiến khi bán hết"
              value={vnd(s.stockProfit)}
              tone={s.stockProfit < 0 ? 'text-red-600' : 'text-emerald-600'}
              sub={s.stockSaleValueWithCost ? `Biên lãi ${pct((s.stockProfit / s.stockSaleValueWithCost) * 100)}` : 'Chưa có giá nhập'}
              tip="Tính trên các mã đã có giá nhập"
            />
          </div>

          {/* Lời lãi theo kỳ */}
          <div className="mb-2 mt-6 flex flex-wrap items-center gap-2">
            <p className="mr-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Lời lãi đã bán</p>
            {PRESETS.map(([key, label, range]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setPreset(key);
                  setRange(range());
                }}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold ${preset === key ? 'border-red-500 bg-red-50 text-red-600' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'}`}
              >
                {label}
              </button>
            ))}
            <div className="flex items-center gap-1">
              <Input type="date" value={from} max={to} onChange={(e) => e.target.value && (setPreset(''), setRange([e.target.value, to]))} className="w-36 py-1 text-xs" />
              <span className="text-gray-400">–</span>
              <Input type="date" value={to} min={from} max={today()} onChange={(e) => e.target.value && (setPreset(''), setRange([from, e.target.value]))} className="w-36 py-1 text-xs" />
            </div>
            {loading && <Spinner className="h-4 w-4" />}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Doanh thu bán hàng" value={vnd(sold.revenue - sold.discount)} sub={`${num(sold.qty)} sản phẩm${sold.discount ? ` · đã trừ giảm giá ${vnd(sold.discount)}` : ''}`} tip="Tiền hàng các đơn không huỷ, không tính phí ship" />
            <Stat label="Giá vốn hàng đã bán" value={vnd(sold.cost)} sub="Số lượng × giá nhập lúc bán" />
            <Stat label="Lãi gộp" value={vnd(sold.profit)} tone={sold.profit < 0 ? 'text-red-600' : 'text-emerald-600'} sub={soldMargin == null ? 'Chưa có giá nhập để tính lãi' : `Biên lãi ${pct(soldMargin)} · gồm cả đơn đang xử lý`} />
            <Stat label="Lãi đã chốt" value={vnd(sold.doneProfit)} tone={sold.doneProfit < 0 ? 'text-red-600' : 'text-emerald-700'} sub={`Đơn hoàn tất · doanh thu ₫${compactVnd(sold.doneRevenue)}`} />
          </div>

          {(s.missingCost > 0 || sold.noCostQty > 0) && (
            <button
              type="button"
              onClick={() => setFilter('nocost')}
              className="mt-3 flex w-full items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 hover:bg-amber-100"
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                <b>{s.missingCost} mã hàng</b> chưa có giá nhập ({num(s.missingCostStock)} cái trong kho)
                {sold.noCostQty > 0 && <>, {num(sold.noCostQty)} sản phẩm đã bán trong kỳ chưa tính được lãi</>}. Bấm để lọc ra và điền giá nhập.
              </span>
            </button>
          )}

          {/* Bảng hàng hoá */}
          <Card className="mt-6 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
              <div className="flex flex-wrap gap-1">
                {FILTERS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === key ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                  >
                    {label} <span className="opacity-60">({counts[key]})</span>
                  </button>
                ))}
              </div>
              <div className="ml-auto flex flex-wrap gap-2">
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm sản phẩm…" className="w-52 py-1.5 pl-8 text-sm" />
                </div>
                <Select value={sort} onChange={(e) => setSort(e.target.value)} className="py-1.5 text-sm">
                  {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Sản phẩm</th>
                    <th className="px-3 py-2 text-right font-semibold">Tồn kho</th>
                    <th className="px-3 py-2 text-right font-semibold">Giá nhập</th>
                    <th className="px-3 py-2 text-right font-semibold">Giá bán</th>
                    <th className="px-3 py-2 text-right font-semibold">Lãi / cái</th>
                    <th className="px-3 py-2 text-right font-semibold">Vốn tồn</th>
                    <th className="px-3 py-2 text-right font-semibold">Đã bán (kỳ)</th>
                    <th className="px-3 py-2 text-right font-semibold">Lãi (kỳ)</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {list.map((r) => {
                    const up = unitProfit(r);
                    const m = margin(r);
                    return (
                      <tr key={r.key} className={r.status !== 'ACTIVE' ? 'bg-gray-50/60 text-gray-500' : 'hover:bg-gray-50/60'}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <img src={assetUrl(r.image)} onError={imgFallback} alt="" className="h-10 w-10 shrink-0 rounded-md border border-gray-100 object-cover" />
                            <div className="min-w-0">
                              <Link to={`/admin/products/${r.productId}`} className="line-clamp-1 max-w-[340px] font-medium text-gray-900 hover:text-red-600" title={r.productName}>
                                {r.productName}
                              </Link>
                              <p className="text-xs text-gray-500">
                                {r.label && <span className="mr-1.5 rounded bg-gray-100 px-1.5 py-0.5 font-medium text-gray-700">{r.label}</span>}
                                {r.category}
                                {r.status !== 'ACTIVE' && <span className="ml-1.5 text-gray-400">· đang ẩn</span>}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <InlineEdit value={r.stock} onSave={(v) => save(r, { stock: v ?? 0 })}>
                            <span className={`font-semibold tabular-nums ${r.stock <= 0 ? 'text-red-600' : r.stock <= LOW ? 'text-amber-600' : 'text-gray-900'}`}>{num(r.stock)}</span>
                          </InlineEdit>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <InlineEdit money value={r.ownCost} placeholder={r.productCost != null ? `Theo SP: ${num(r.productCost)}` : 'Giá nhập'} onSave={(v) => save(r, { costPrice: v })}>
                            {r.cost == null ? (
                              <span className="text-xs font-semibold text-amber-600">+ Thêm giá nhập</span>
                            ) : (
                              <span className="tabular-nums">
                                {vnd(r.cost)}
                                {r.ownCost == null && <span className="block text-[10px] text-gray-400">theo giá SP</span>}
                              </span>
                            )}
                          </InlineEdit>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{vnd(r.price)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {up == null ? (
                            <span className="text-gray-300">—</span>
                          ) : (
                            <span className={up < 0 ? 'text-red-600' : 'text-emerald-600'}>
                              <b>{vnd(up)}</b>
                              <span className="block text-xs">{pct(m)}</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-gray-700">{r.cost == null ? <span className="text-gray-300">—</span> : vnd(stockValue(r))}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.soldQty ? (
                            <>
                              <b>{num(r.soldQty)}</b>
                              <span className="block text-xs text-gray-500">₫{compactVnd(r.soldRevenue)}</span>
                            </>
                          ) : (
                            <span className="text-gray-300">0</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {r.soldProfit == null ? <span className="font-normal text-gray-300">—</span> : <span className={r.soldProfit < 0 ? 'text-red-600' : 'text-emerald-600'}>{vnd(r.soldProfit)}</span>}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" variant="outline" onClick={() => setReceiving(r)}>
                            <PackagePlus size={14} /> Nhập hàng
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {!list.length && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-gray-400">Không có sản phẩm phù hợp</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
              Phiên bản / phân loại chưa điền giá nhập sẽ dùng giá nhập của sản phẩm. Lãi trong kỳ chưa trừ mã giảm giá; tổng lãi phía trên đã trừ.
            </p>
          </Card>
        </>
      )}

      {receiving && (
        <ReceiveModal
          row={receiving}
          onClose={() => setReceiving(null)}
          onDone={(msg) => {
            setReceiving(null);
            flash(msg);
            reload();
          }}
        />
      )}

      <Modal open={showLogs} title="Lịch sử nhập / điều chỉnh kho" onClose={() => setShowLogs(false)} wide>
        {!data?.logs?.length ? (
          <p className="py-8 text-center text-sm text-gray-400">Chưa có lần nhập kho nào</p>
        ) : (
          <div className="max-h-[65vh] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-xs text-gray-500">
                <tr>
                  <th className="py-2 text-left font-semibold">Thời gian</th>
                  <th className="py-2 text-left font-semibold">Sản phẩm</th>
                  <th className="py-2 text-right font-semibold">SL</th>
                  <th className="py-2 text-right font-semibold">Giá nhập</th>
                  <th className="py-2 text-right font-semibold">Tồn sau</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap py-2 pr-2 text-xs text-gray-500">{new Date(l.createdAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="py-2 pr-2">
                      <p className="line-clamp-1">{l.productName}</p>
                      <p className="text-xs text-gray-500">
                        <span className={`mr-1 font-semibold ${l.type === 'IMPORT' ? 'text-emerald-600' : 'text-blue-600'}`}>{l.type === 'IMPORT' ? 'Nhập hàng' : 'Điều chỉnh'}</span>
                        {l.label && `· ${l.label} `}
                        {l.note && `· ${l.note}`}
                      </p>
                    </td>
                    <td className={`py-2 text-right font-semibold tabular-nums ${l.quantity < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {l.quantity > 0 ? '+' : ''}
                      {num(l.quantity)}
                    </td>
                    <td className="py-2 text-right tabular-nums">{l.unitCost == null ? '—' : vnd(l.unitCost)}</td>
                    <td className="py-2 text-right tabular-nums">{num(l.stockAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}
