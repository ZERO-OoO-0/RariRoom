import { resolveAvatarUrl } from '@/lib/avatar';

const PALETTES = [
  ['#2b4d78', '#7ab6ff'],
  ['#4a2f57', '#e0a6ff'],
  ['#234a3c', '#7de3b0'],
  ['#5a3a24', '#ffc98a'],
  ['#5b2b34', '#ff9aa8'],
  ['#2c3e5c', '#9fd8ff'],
];

function paletteIndex(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return hash % PALETTES.length;
}

export default function Avatar({
  name,
  src,
  size = 32,
  className = '',
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const palette = PALETTES[paletteIndex(name || '?')];
  const initial = (name || '?').slice(0, 1).toUpperCase();
  const url = src ? resolveAvatarUrl(src, '') : null;
  const style = {
    width: size,
    height: size,
    background: `linear-gradient(140deg, ${palette[0]}, ${palette[1]}33)`,
    color: palette[1],
    fontSize: Math.max(11, Math.round(size * 0.42)),
  };
  return (
    <span className={`avatar ${className}`} style={style} title={name}>
      {url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span>{initial}</span>}
    </span>
  );
}
