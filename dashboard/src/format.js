const US = 'en-US';

export const fmt = (v, d = 0) => Number(v).toLocaleString(US, { minimumFractionDigits: d, maximumFractionDigits: d });
export const kwd = (v, d = 0) => `${fmt(v, d)} KWD`;
export const compact = (v) => new Intl.NumberFormat(US, { notation: 'compact', maximumFractionDigits: 1 }).format(v);

// A probability as a readable percentage: 63%, 2.4%, 0.043%
export const pct = (p) => {
  const x = p * 100;
  if (x >= 10) return `${x.toFixed(0)}%`;
  if (x >= 1) return `${x.toFixed(1)}%`;
  if (x >= 0.1) return `${x.toFixed(2)}%`;
  return `${x.toFixed(3)}%`;
};

export const hex = (c) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

// Every 'step'-th value, for charts (the full arrays have one value per review budget).
export const thin = (arr, step = 10) => arr.filter((_, i) => i % step === 0 || i === arr.length - 1);
