// Cách đọc voucher quà đăng ký: 50000 -> "50K", 1000000 -> "1TR", PERCENT 10 -> "10%"
export const vndShort = (n) => (n >= 1000000 && n % 100000 === 0 ? `${(n / 1000000).toLocaleString('vi-VN')}TR` : `${Math.round(n / 1000)}K`);

export const welcomeShort = (w) => (w.type === 'PERCENT' ? `${w.value}%` : vndShort(w.value));

// "50K cho đơn từ 150K" / "10% (tối đa 100K)"
export const welcomeSummary = (w) =>
  `${welcomeShort(w)}${w.type === 'PERCENT' && w.maxDiscount ? ` (tối đa ${vndShort(w.maxDiscount)})` : ''}${w.minOrder ? ` cho đơn từ ${vndShort(w.minOrder)}` : ''}`;
