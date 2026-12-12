import Chip from '@mui/material/Chip';
import { alpha } from '@mui/material/styles';

const TONES = { caught: 'success', cleared: 'warning', missed: 'error', below: 'grey' };

// A tonal status chip. labels = { caught, cleared, missed, below } is the text for each outcome of a review.
export default function StatusChip({ status, labels }) {
  const tone = TONES[status];
  return (
    <Chip size="small" label={labels[status]}
      sx={(t) => {
        const main = tone === 'grey' ? t.palette.text.secondary : t.palette[tone].main;
        return { bgcolor: alpha(main, tone === 'grey' ? 0.08 : 0.12), color: tone === 'grey' ? t.palette.text.secondary : t.palette[tone].dark, fontWeight: 650 };
      }} />
  );
}

// Small chips for the warning signs in a table cell.
export function SignChips({ items, max = 2 }) {
  if (!items.length) return null;
  const shown = items.slice(0, max);
  return (
    <>
      {shown.map((s) => <Chip key={s} size="small" variant="outlined" label={s} sx={{ mr: 0.5, fontWeight: 500, height: 22 }} />)}
      {items.length > max && <Chip size="small" variant="outlined" label={`+${items.length - max}`} sx={{ fontWeight: 500, height: 22 }} />}
    </>
  );
}
