import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import StockBook from './StockBook';
import StockHistory from './StockHistory';
import WebInventory from './WebInventory';

// Quản lý kho: "Kho của tôi" (hàng thực tế shop tự nhập) là chính; tồn kho theo sản phẩm đăng web để ở tab riêng
const TABS = [
  ['', 'Kho của tôi'],
  ['history', 'Lịch sử nhập / bán'],
  ['web', 'Sản phẩm trên web'],
];

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : '';
  const [toast, setToast] = useState('');
  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };
  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Quản lý kho</h1>
      <div className="mb-4 mt-3 flex gap-1 overflow-x-auto border-b border-gray-200">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setParams(k ? { tab: k } : {}, { replace: true })}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? 'border-red-500 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === '' && <StockBook flash={flash} />}
      {tab === 'history' && <StockHistory flash={flash} />}
      {tab === 'web' && <WebInventory />}
      {toast && <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}
