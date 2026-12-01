import { useState } from 'react';
import { Gift, Pencil } from 'lucide-react';
import useFetch from '../hooks/useFetch';
import { formatPrice } from '../lib/api';
import { welcomeSummary } from '../lib/welcome';
import { adminApi } from './adminApi';
import { Button, Card, Field, Input, Modal, MoneyInput, Select, errorText } from './ui';

// Quà đăng ký thành viên: bật/tắt, mức giảm, đơn tối thiểu, hạn dùng – chỉ chủ shop chỉnh
export default function WelcomeVoucherCard() {
  const { data: w, reload } = useFetch(() => adminApi.coupons.welcome(), []);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!w) return null;

  const toggle = async () => {
    setBusy(true);
    try {
      const { type, value, maxDiscount, minOrder, validDays } = w;
      await adminApi.coupons.saveWelcome({ enabled: !w.enabled, type, value, maxDiscount, minOrder, validDays });
      reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!confirm(`Tắt ${w.stats.open} mã quà đăng ký khách chưa dùng? Khách sẽ không dùng được các mã này nữa.`)) return;
    try {
      const { disabled } = await adminApi.coupons.disableUnusedWelcome();
      alert(`Đã tắt ${disabled} mã`);
      reload();
    } catch (err) {
      alert(errorText(err));
    }
  };

  return (
    <Card className="mb-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${w.enabled ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-400'}`}>
          <Gift size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-gray-900">
            Quà đăng ký thành viên{' '}
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${w.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-600'}`}>
              {w.enabled ? 'Đang bật' : 'Đã tắt'}
            </span>
          </p>
          <p className="text-sm text-gray-600">
            Khách tạo tài khoản mới nhận mã giảm <b>{welcomeSummary(w)}</b>, dùng 1 lần
            {w.validDays ? `, hết hạn sau ${w.validDays} ngày` : ', không hết hạn'}.
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            Đã phát {w.stats.issued} mã · khách đã dùng {w.stats.used} · còn {w.stats.open} mã chưa dùng
            {w.stats.open > 0 && (
              <button type="button" onClick={revoke} className="ml-2 font-semibold text-red-600 hover:underline">
                Thu hồi mã chưa dùng
              </button>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil size={15} /> Chỉnh
          </Button>
          <Button variant={w.enabled ? 'outline' : 'primary'} loading={busy} onClick={toggle}>
            {w.enabled ? 'Tắt quà' : 'Bật quà'}
          </Button>
        </div>
      </div>
      {editing && (
        <WelcomeModal
          value={w}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      )}
    </Card>
  );
}

function WelcomeModal({ value, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...value }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const percent = form.type === 'PERCENT';

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await adminApi.coupons.saveWelcome({
        enabled: form.enabled,
        type: form.type,
        value: Number(form.value) || 0,
        maxDiscount: percent ? form.maxDiscount || null : null,
        minOrder: form.minOrder || 0,
        validDays: form.validDays ? Number(form.validDays) : null,
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Quà đăng ký thành viên"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" form="welcome-form" loading={saving}>Lưu</Button>
        </>
      }
    >
      <form id="welcome-form" onSubmit={save} className="grid grid-cols-2 gap-3">
        <label className="col-span-2 flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold">
          <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} className="h-4 w-4 accent-red-600" />
          Tặng voucher khi khách đăng ký tài khoản
        </label>
        <Field label="Kiểu giảm">
          <Select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value, value: '' }))}>
            <option value="FIXED">Giảm số tiền</option>
            <option value="PERCENT">Giảm theo %</option>
          </Select>
        </Field>
        <Field label={percent ? 'Giảm (%)' : 'Số tiền giảm'} required>
          {percent ? (
            <Input inputMode="numeric" value={form.value} onChange={(e) => set('value', e.target.value.replace(/\D/g, ''))} placeholder="VD: 10" />
          ) : (
            <MoneyInput value={form.value} onChange={(v) => set('value', v)} placeholder="VD: 100.000" />
          )}
        </Field>
        {percent && (
          <Field label="Giảm tối đa" hint="Để trống = không giới hạn">
            <MoneyInput value={form.maxDiscount} onChange={(v) => set('maxDiscount', v)} placeholder="VD: 100.000" />
          </Field>
        )}
        <Field label="Đơn tối thiểu" hint="0 = đơn nào cũng dùng được">
          <MoneyInput value={form.minOrder} onChange={(v) => set('minOrder', v)} placeholder="VD: 300.000" />
        </Field>
        <Field label="Hạn dùng (ngày)" hint="Để trống = không hết hạn">
          <Input inputMode="numeric" value={form.validDays ?? ''} onChange={(e) => set('validDays', e.target.value.replace(/\D/g, ''))} placeholder="VD: 30" />
        </Field>
        {Number(form.value) > 0 && (
          <p className="col-span-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">
            Khách mới sẽ nhận: giảm <b>{welcomeSummary({ ...form, value: Number(form.value) })}</b>
            {!percent && form.minOrder > 0 && form.value >= form.minOrder && <> – lưu ý số tiền giảm ≥ đơn tối thiểu ({formatPrice(form.minOrder)})</>}
          </p>
        )}
        <p className="col-span-2 text-xs text-gray-500">
          Thay đổi chỉ áp dụng cho khách đăng ký từ bây giờ. Mã đã phát trước đó giữ nguyên mức cũ. Muốn huỷ các mã đó thì bấm <b>Thu hồi mã chưa dùng</b>.
        </p>
        {error && <p className="col-span-2 text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
