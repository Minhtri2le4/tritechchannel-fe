import { useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Minus, MoreVertical, PackagePlus, Pencil, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import useFetch from '../../hooks/useFetch';
import { assetUrl, imgFallback } from '../../lib/api';
import { adminApi } from '../adminApi';
import { Button, ErrorBox, Field, Input, Modal, MoneyInput, Spinner, errorText } from '../ui';

// "Kho của tôi": chủ shop tự nhập hàng đang có thật (chụp ảnh, giá nhập, giá bán, số lượng).
// Bấm Bán để trừ kho và ghi lãi thật; Nhập thêm để cộng kho (giá nhập tính bình quân).

const num = (n) => Math.round(n || 0).toLocaleString('vi-VN');
const vnd = (n) => `${n < 0 ? '-' : ''}${num(Math.abs(n || 0))}đ`;
const pct = (profit, price) => (price > 0 ? `${((profit / price) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%` : '');

// Ảnh chụp điện thoại thường 3–8MB: thu nhỏ còn cạnh dài 1280px (JPEG) trước khi tải lên
const shrinkImage = (file) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => {
        URL.revokeObjectURL(url);
        resolve(b ? new File([b], 'hang.jpg', { type: 'image/jpeg' }) : file);
      }, 'image/jpeg', 0.85);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });

function PhotoPicker({ value, onChange }) {
  const camRef = useRef(null);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (files) => {
    if (!files?.[0]) return;
    setBusy(true);
    setErr('');
    try {
      const { data } = await adminApi.upload([await shrinkImage(files[0])]);
      onChange(data[0].url);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
      if (camRef.current) camRef.current.value = '';
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-gray-300 bg-gray-50">
        {busy ? (
          <Loader2 className="animate-spin text-gray-400" />
        ) : value ? (
          <>
            <img src={assetUrl(value)} onError={imgFallback} alt="" className="h-full w-full object-cover" />
            <button type="button" onClick={() => onChange(null)} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white" aria-label="Bỏ ảnh">
              <X size={12} />
            </button>
          </>
        ) : (
          <ImagePlus className="text-gray-300" />
        )}
      </div>
      <div className="flex flex-col gap-2">
        <button type="button" disabled={busy} onClick={() => camRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
          <Camera size={14} /> Chụp ảnh
        </button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 disabled:opacity-50">
          <ImagePlus size={14} /> Chọn ảnh có sẵn
        </button>
        {err && <p className="text-[11px] text-red-600">{err}</p>}
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files)} />
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files)} />
    </div>
  );
}

function Qty({ value, onChange, max }) {
  const set = (v) => onChange(Math.max(0, max != null ? Math.min(max, v) : v));
  return (
    <div className="flex items-center">
      <button type="button" onClick={() => set((Number(value) || 0) - 1)} className="flex h-10 w-10 items-center justify-center rounded-l-lg border border-gray-300 text-gray-600 hover:bg-gray-50">
        <Minus size={16} />
      </button>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '') === '' ? '' : Number(e.target.value.replace(/\D/g, '')))}
        className="h-10 w-16 border-y border-gray-300 text-center text-sm font-semibold outline-none"
      />
      <button type="button" onClick={() => set((Number(value) || 0) + 1)} className="flex h-10 w-10 items-center justify-center rounded-r-lg border border-gray-300 text-gray-600 hover:bg-gray-50">
        <Plus size={16} />
      </button>
    </div>
  );
}

function ProfitLine({ cost, price, qty = 1, label = 'Lời mỗi cái' }) {
  if (!price) return null;
  const p = (price - (cost || 0)) * qty;
  return (
    <div className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${p < 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
      <span>{label}</span>
      <b>
        {vnd(p)} <span className="font-normal opacity-80">{pct(price - (cost || 0), price)}</span>
      </b>
    </div>
  );
}

let rowKey = 0;
const newRow = (from) => ({
  key: ++rowKey,
  variant: '',
  costPrice: from?.costPrice ?? null,
  salePrice: from?.salePrice ?? null,
  quantity: 1,
});
const rowBody = (r) => ({
  variant: r.variant.trim() || null,
  costPrice: r.costPrice || 0,
  salePrice: r.salePrice || 0,
  quantity: Number(r.quantity) || 0,
});

// Một phân loại trong form: tên phân loại, giá nhập, giá bán, số lượng
function VariantRow({ row, index, many, onChange, onRemove }) {
  const set = (k, v) => onChange({ ...row, [k]: v });
  const profit = (row.salePrice || 0) - (row.costPrice || 0);
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
      <div className="flex items-center gap-2">
        <Input
          value={row.variant}
          onChange={(e) => set('variant', e.target.value)}
          placeholder={many ? `Phân loại ${index + 1}, VD: Trắng / Đen / 128GB` : 'Phân loại / tình trạng (không bắt buộc)'}
          maxLength={255}
          className="flex-1 bg-white"
        />
        {many && (
          <button type="button" onClick={onRemove} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Bỏ phân loại này">
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Giá nhập (1 cái)">
          <MoneyInput value={row.costPrice} onChange={(v) => set('costPrice', v)} placeholder="11.500.000" />
        </Field>
        <Field label="Giá bán (1 cái)">
          <MoneyInput value={row.salePrice} onChange={(v) => set('salePrice', v)} placeholder="13.290.000" />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Qty value={row.quantity} onChange={(v) => set('quantity', v)} />
        {row.salePrice ? (
          <p className={`text-right text-sm ${profit < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
            Lời <b>{vnd(profit)}</b>/cái <span className="opacity-70">{pct(profit, row.salePrice)}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

// Thêm / sửa món hàng (một món có thể nhiều phân loại)
function ProductModal({ group, onClose, onSaved }) {
  const head = group?.[0];
  const [f, setF] = useState(() => ({ name: head?.name || '', image: head?.image || null, note: head?.note || '' }));
  const [rows, setRows] = useState(() =>
    group ? group.map((it) => ({ key: ++rowKey, id: it.id, orig: it, variant: it.variant || '', costPrice: it.costPrice, salePrice: it.salePrice, quantity: it.quantity })) : [newRow()],
  );
  const [removed, setRemoved] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const many = rows.length > 1;

  const addRow = () => setRows((rs) => [...rs, newRow(rs[rs.length - 1])]);
  const removeRow = (r) => {
    if (r.id && !confirm(`Xoá phân loại "${r.variant || 'này'}" khỏi kho? Lịch sử bán vẫn được giữ.`)) return;
    if (r.id) setRemoved((x) => [...x, r.id]);
    setRows((rs) => rs.filter((x) => x.key !== r.key));
  };

  const save = async (e) => {
    e.preventDefault();
    if (many && rows.some((r) => !r.variant.trim())) {
      setErr('Có nhiều phân loại thì đặt tên cho từng phân loại (VD: Trắng, Đen…)');
      return;
    }
    setBusy(true);
    setErr('');
    const shared = { name: f.name.trim(), image: f.image, note: f.note };
    try {
      if (!group) {
        await adminApi.stock.create({ ...shared, variants: rows.map(rowBody) });
      } else {
        for (const id of removed) await adminApi.stock.remove(id);
        for (const r of rows.filter((x) => x.id)) await adminApi.stock.update(r.id, { ...shared, ...rowBody(r) });
        const fresh = rows.filter((x) => !x.id);
        if (fresh.length) await adminApi.stock.create({ ...shared, groupId: head.groupId ?? head.id, variants: fresh.map(rowBody) });
      }
      onSaved(group ? 'Đã lưu' : `Đã thêm "${shared.name}"${many ? ` (${rows.length} phân loại)` : ''} vào kho`);
    } catch (e2) {
      setErr(errorText(e2));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={group ? 'Sửa món hàng' : 'Thêm hàng vào kho'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Huỷ</Button>
          <Button type="submit" form="stock-item" loading={busy} disabled={!f.name.trim() || !rows.length}>{group ? 'Lưu' : 'Thêm vào kho'}</Button>
        </>
      }
    >
      <form id="stock-item" onSubmit={save} className="space-y-3">
        <PhotoPicker value={f.image} onChange={(v) => set('image', v)} />
        <Field label="Tên hàng" required>
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="VD: Sạc dự phòng Vention 10.000mAh 35W" autoFocus={!group} maxLength={255} />
        </Field>
        <div>
          <p className="mb-1.5 text-sm font-medium text-gray-700">{many ? `Phân loại (${rows.length})` : 'Giá & số lượng'}</p>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <VariantRow key={r.key} row={r} index={i} many={many} onChange={(nr) => setRows((rs) => rs.map((x) => (x.key === r.key ? nr : x)))} onRemove={() => removeRow(r)} />
            ))}
          </div>
          <button type="button" onClick={addRow} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-300 py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-400 hover:bg-gray-50">
            <Plus size={16} /> Thêm phân loại (màu, dung lượng…)
          </button>
        </div>
        <Field label="Ghi chú">
          <Input value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="Nhập từ đâu, IMEI, bảo hành…" maxLength={500} />
        </Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </form>
    </Modal>
  );
}

// Bán ra: trừ kho + ghi lãi
function SellModal({ item, onClose, onDone }) {
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(item.salePrice || null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const q = Number(qty) || 0;
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      const { data } = await adminApi.stock.sell(item.id, { quantity: q, unitPrice: price || 0, note: note || null });
      onDone(`Đã bán ${q} cái – lời ${vnd(data.profit)}`);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Bán hàng"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Huỷ</Button>
          <Button loading={busy} disabled={q < 1 || q > item.quantity} onClick={submit}>
            <ShoppingBag size={16} /> Xác nhận đã bán
          </Button>
        </>
      }
    >
      <ItemHead item={item} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label={`Số lượng (còn ${item.quantity})`}>
          <Qty value={qty} onChange={setQty} max={item.quantity} />
        </Field>
        <Field label="Giá bán thực tế (1 cái)">
          <MoneyInput value={price} onChange={setPrice} />
        </Field>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm">
        <span className="text-gray-600">Khách trả</span>
        <b>{vnd((price || 0) * q)}</b>
      </div>
      <div className="mt-2">
        <ProfitLine cost={item.costPrice} price={price || 0} qty={q} label="Tiền lời" />
      </div>
      <Field label="Ghi chú" className="mt-3">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tên / SĐT khách, bán ở đâu…" maxLength={255} />
      </Field>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

// Nhập thêm hàng cho món đã có
function ReceiveModal({ item, onClose, onDone }) {
  const [qty, setQty] = useState(1);
  const [cost, setCost] = useState(item.costPrice || null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const q = Number(qty) || 0;
  const avg = item.quantity > 0 ? Math.round((item.quantity * item.costPrice + q * (cost || 0)) / (item.quantity + q || 1)) : cost || 0;
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      await adminApi.stock.receive(item.id, { quantity: q, unitCost: cost || 0 });
      onDone(`Đã nhập thêm ${q} cái`);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Nhập thêm hàng"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Huỷ</Button>
          <Button loading={busy} disabled={q < 1} onClick={submit}>
            <PackagePlus size={16} /> Nhập kho
          </Button>
        </>
      }
    >
      <ItemHead item={item} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Số lượng nhập">
          <Qty value={qty} onChange={setQty} />
        </Field>
        <Field label="Giá nhập lô này (1 cái)">
          <MoneyInput value={cost} onChange={setCost} />
        </Field>
      </div>
      <div className="mt-3 space-y-1 rounded-lg bg-gray-50 px-3 py-2 text-sm">
        <p className="flex justify-between"><span className="text-gray-600">Số lượng</span><b>{num(item.quantity)} → {num(item.quantity + q)}</b></p>
        <p className="flex justify-between"><span className="text-gray-600">Giá nhập bình quân</span><b>{vnd(item.costPrice)} → {vnd(avg)}</b></p>
      </div>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

function ItemHead({ item }) {
  return (
    <div className="flex items-center gap-3">
      <img src={assetUrl(item.image)} onError={imgFallback} alt="" className="h-14 w-14 rounded-lg border border-gray-100 object-cover" />
      <div className="min-w-0">
        <p className="line-clamp-2 font-semibold text-gray-900">{item.name}</p>
        {item.variant && <p className="text-xs text-gray-500">{item.variant}</p>}
      </div>
    </div>
  );
}

// Món có nhiều phân loại: mỗi phân loại một dòng, có nút Bán / Nhập riêng
function GroupCard({ items, onSell, onReceive, onEdit, onDelete }) {
  const it = items[0];
  const single = items.length === 1;
  const [menu, setMenu] = useState(false);
  const total = items.reduce((s, x) => s + Math.max(x.quantity, 0), 0);
  const soldQty = items.reduce((s, x) => s + x.soldQty, 0);
  const soldProfit = items.reduce((s, x) => s + x.soldProfit, 0);
  const out = total <= 0;
  if (single) return <ItemCard it={it} onSell={() => onSell(it)} onReceive={() => onReceive(it)} onEdit={onEdit} onDelete={onDelete} />;
  return (
    <div className={`flex flex-col rounded-xl border border-gray-200 bg-white ${out ? 'opacity-70' : ''}`}>
      <div className="flex gap-3 p-3">
        <button type="button" onClick={onEdit} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-gray-50">
          <img src={assetUrl(it.image)} onError={imgFallback} alt="" className="h-full w-full object-cover" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <p className="line-clamp-2 flex-1 text-sm font-semibold text-gray-900">{it.name}</p>
            <CardMenu open={menu} setOpen={setMenu} onEdit={onEdit} onDelete={onDelete} />
          </div>
          <p className="text-xs text-gray-500">
            {items.length} phân loại · {out ? <b className="text-gray-700">hết hàng</b> : <>còn <b className="text-gray-800">{num(total)}</b> cái</>}
          </p>
        </div>
      </div>
      <StockTotals items={items} />
      <div className="divide-y divide-gray-100 border-t border-gray-100">
        {items.map((v) => {
          const vOut = v.quantity <= 0;
          const p = v.salePrice - v.costPrice;
          return (
            <div key={v.id} className={`flex items-center gap-2 px-3 py-2 ${vOut ? 'opacity-60' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm">
                  <span className="truncate font-medium text-gray-900">{v.variant || 'Mặc định'}</span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${vOut ? 'bg-gray-200 text-gray-600' : v.quantity <= 1 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-700'}`}>
                    {vOut ? 'Hết' : `SL ${num(v.quantity)}`}
                  </span>
                </p>
                <p className="truncate text-[11px] text-gray-500">
                  {num(v.costPrice)} → {num(v.salePrice)} · <span className={p < 0 ? 'text-red-600' : 'text-emerald-600'}>lời {num(p)}</span>
                </p>
              </div>
              <button type="button" disabled={vOut} onClick={() => onSell(v)} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-600 disabled:bg-gray-50 disabled:text-gray-300">
                <ShoppingBag size={13} /> Bán
              </button>
              <button type="button" onClick={() => onReceive(v)} className="shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50" aria-label="Nhập thêm" title="Nhập thêm">
                <PackagePlus size={15} />
              </button>
            </div>
          );
        })}
      </div>
      {soldQty > 0 && (
        <p className="mt-auto border-t border-gray-100 px-3 py-1.5 text-[11px] text-gray-500">
          Đã bán {num(soldQty)} cái · lời <b className="text-emerald-600">{vnd(soldProfit)}</b>
        </p>
      )}
    </div>
  );
}

// Tổng tiền vốn đang nằm trong món này (số lượng còn × giá nhập), thu về và lời nếu bán hết
function StockTotals({ items }) {
  const live = items.filter((x) => x.quantity > 0);
  if (!live.length) return null;
  const cost = live.reduce((s, x) => s + x.quantity * x.costPrice, 0);
  const sale = live.reduce((s, x) => s + x.quantity * x.salePrice, 0);
  return (
    <div className="mx-3 mb-3 grid grid-cols-3 gap-1 rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-500">
      <span>Tổng vốn<b className="block text-sm text-gray-900">{num(cost)}</b></span>
      <span>Bán hết thu<b className="block text-sm text-gray-900">{num(sale)}</b></span>
      <span>
        Lời dự kiến<b className={`block text-sm ${sale - cost < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{num(sale - cost)}</b>
        {cost > 0 && <span className={sale - cost < 0 ? 'text-red-600' : 'text-emerald-700'}>lãi {pct(sale - cost, cost)} vốn</span>}
      </span>
    </div>
  );
}

function CardMenu({ open, setOpen, onEdit, onDelete }) {
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((m) => !m)} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label="Thêm">
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="absolute right-0 top-7 z-10 w-32 rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-lg" onMouseLeave={() => setOpen(false)}>
          <button type="button" onClick={() => { setOpen(false); onEdit(); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-gray-50"><Pencil size={14} /> Sửa</button>
          <button type="button" onClick={() => { setOpen(false); onDelete(); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-red-600 hover:bg-red-50"><Trash2 size={14} /> Xoá</button>
        </div>
      )}
    </div>
  );
}

function ItemCard({ it, onSell, onReceive, onEdit, onDelete }) {
  const [menu, setMenu] = useState(false);
  const profit = it.salePrice - it.costPrice;
  const out = it.quantity <= 0;
  return (
    <div className={`flex flex-col rounded-xl border bg-white ${out ? 'border-gray-200 opacity-70' : 'border-gray-200'}`}>
      <div className="flex gap-3 p-3">
        <button type="button" onClick={onEdit} className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-gray-50">
          <img src={assetUrl(it.image)} onError={imgFallback} alt="" className="h-full w-full object-cover" />
          <span className={`absolute bottom-1 left-1 rounded px-1.5 py-0.5 text-[11px] font-bold ${out ? 'bg-gray-700 text-white' : it.quantity <= 1 ? 'bg-amber-500 text-white' : 'bg-black/70 text-white'}`}>
            {out ? 'Hết' : `SL ${num(it.quantity)}`}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <p className="line-clamp-2 flex-1 text-sm font-semibold text-gray-900">{it.name}</p>
            <CardMenu open={menu} setOpen={setMenu} onEdit={onEdit} onDelete={onDelete} />
          </div>
          {it.variant && <p className="truncate text-xs text-gray-500">{it.variant}</p>}
          <div className="mt-1.5 grid grid-cols-3 gap-1 text-[11px] text-gray-500">
            <span>Nhập<b className="block text-xs text-gray-800">{num(it.costPrice)}</b></span>
            <span>Bán<b className="block text-xs text-gray-800">{num(it.salePrice)}</b></span>
            <span>Lời<b className={`block text-xs ${profit < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{num(profit)}</b></span>
          </div>
        </div>
      </div>
      {it.quantity > 1 && <StockTotals items={[it]} />}
      {it.soldQty > 0 && (
        <p className="border-t border-gray-100 px-3 py-1.5 text-[11px] text-gray-500">
          Đã bán {num(it.soldQty)} cái · lời <b className="text-emerald-600">{vnd(it.soldProfit)}</b>
        </p>
      )}
      <div className="mt-auto grid grid-cols-2 border-t border-gray-100 text-sm font-semibold">
        <button type="button" disabled={out} onClick={onSell} className="flex items-center justify-center gap-1.5 py-2.5 text-red-600 hover:bg-red-50 disabled:text-gray-300 disabled:hover:bg-transparent">
          <ShoppingBag size={15} /> Bán
        </button>
        <button type="button" onClick={onReceive} className="flex items-center justify-center gap-1.5 border-l border-gray-100 py-2.5 text-gray-700 hover:bg-gray-50">
          <PackagePlus size={15} /> Nhập thêm
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-0.5 text-lg font-bold tabular-nums sm:text-xl ${tone || 'text-gray-900'}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-500 sm:text-xs">{sub}</p>}
    </div>
  );
}

const FILTERS = [
  ['in', 'Còn hàng', (g) => g.some((i) => i.quantity > 0)],
  ['out', 'Hết hàng', (g) => g.every((i) => i.quantity <= 0)],
  ['all', 'Tất cả', () => true],
];

export default function StockBook({ flash }) {
  const { data, error, reload } = useFetch(() => adminApi.stock.list(), []);
  const [filter, setFilter] = useState('in');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null); // { type: 'add'|'edit'|'sell'|'receive', item | group }

  const items = useMemo(() => data?.items || [], [data]);
  // Gom các phân loại cùng groupId thành một món
  const groups = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const k = it.groupId ?? it.id;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    return [...map.values()].map((g) => g.sort((a, b) => a.id - b.id));
  }, [items]);
  const list = useMemo(() => {
    const fn = FILTERS.find((f) => f[0] === filter)[2];
    const s = q.trim().toLowerCase();
    return groups.filter((g) => fn(g) && (!s || g.map((i) => `${i.name} ${i.variant || ''} ${i.note || ''}`).join(' ').toLowerCase().includes(s)));
  }, [groups, filter, q]);

  const done = (msg) => {
    setModal(null);
    flash(msg);
    reload();
  };
  const remove = async (g) => {
    const extra = g.length > 1 ? ` (cả ${g.length} phân loại)` : '';
    if (!confirm(`Xoá "${g[0].name}"${extra} khỏi kho? Lịch sử bán của món này vẫn được giữ.`)) return;
    try {
      for (const it of g) await adminApi.stock.remove(it.id);
      done('Đã xoá');
    } catch (e) {
      flash(errorText(e));
    }
  };

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <div className="flex justify-center py-20"><Spinner /></div>;
  const s = data.summary;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Hàng trong kho" value={`${num(s.quantity)} cái`} sub={`${s.inStockItems} món còn · ${s.outOfStock} món hết`} />
        <Stat label="Vốn đang nằm trong kho" value={vnd(s.costValue)} sub={`Bán hết thu về ${vnd(s.saleValue)}`} />
        <Stat
          label="Lời dự kiến khi bán hết"
          value={vnd(s.expectedProfit)}
          tone={s.expectedProfit < 0 ? 'text-red-600' : 'text-emerald-600'}
          sub={s.costValue > 0 ? <>Lãi <b className="text-gray-800">{pct(s.expectedProfit, s.costValue)}</b> trên vốn · {pct(s.expectedProfit, s.saleValue)} trên giá bán</> : null}
        />
        <Stat
          label="Đã bán tháng này"
          value={vnd(s.month.profit)}
          tone="text-emerald-600"
          sub={`Lời · ${num(s.month.qty)} cái, thu ${vnd(s.month.revenue)}${s.today.qty ? ` · hôm nay lời ${vnd(s.today.profit)}` : ''}`}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-gray-100 p-0.5">
          {FILTERS.map(([k, label, fn]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${filter === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
              {label} <span className="opacity-60">{groups.filter(fn).length}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm hàng trong kho…" className="py-1.5 pl-8 text-sm" />
        </div>
        <Button className="ml-auto" onClick={() => setModal({ type: 'add' })}>
          <Plus size={16} /> Thêm hàng
        </Button>
      </div>

      {!items.length ? (
        <div className="mt-6 rounded-xl border border-dashed border-gray-300 bg-white px-4 py-12 text-center">
          <Camera className="mx-auto text-gray-300" size={36} />
          <p className="mt-2 font-semibold text-gray-800">Kho đang trống</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">Bấm <b>Thêm hàng</b>, chụp ảnh món hàng, điền giá nhập, giá bán và số lượng. Tiền lời tự tính.</p>
          <Button className="mt-4" onClick={() => setModal({ type: 'add' })}><Plus size={16} /> Thêm hàng đầu tiên</Button>
        </div>
      ) : !list.length ? (
        <p className="mt-6 text-center text-sm text-gray-400">Không có hàng phù hợp</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((g) => (
            <GroupCard
              key={g[0].groupId ?? g[0].id}
              items={g}
              onSell={(it) => setModal({ type: 'sell', item: it })}
              onReceive={(it) => setModal({ type: 'receive', item: it })}
              onEdit={() => setModal({ type: 'edit', group: g })}
              onDelete={() => remove(g)}
            />
          ))}
        </div>
      )}

      {modal?.type === 'add' && <ProductModal onClose={() => setModal(null)} onSaved={done} />}
      {modal?.type === 'edit' && <ProductModal group={modal.group} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.type === 'sell' && <SellModal item={modal.item} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'receive' && <ReceiveModal item={modal.item} onClose={() => setModal(null)} onDone={done} />}
    </div>
  );
}
