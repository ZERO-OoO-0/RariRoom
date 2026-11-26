/**
 * 播放器与输入区的小图标。线条风格与主站使用的 Lucide 保持一致。
 */

export type GlyphName =
  | 'play'
  | 'pause'
  | 'send'
  | 'volume'
  | 'volume-off'
  | 'expand'
  | 'shrink'
  | 'refresh'
  | 'close'
  | 'back-10'
  | 'forward-10'
  | 'restart';

export default function Glyph({ name, size = 16 }: { name: GlyphName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (name) {
    case 'play':
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <path d="M8 5.5v13l11-6.5Z" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <rect x="6" y="5" width="4" height="14" rx="1" />
          <rect x="14" y="5" width="4" height="14" rx="1" />
        </svg>
      );
    case 'send':
      return (
        <svg {...common}>
          <path d="m21.5 2.5-7 19-4.2-8.3-8.3-4.2Z" />
          <path d="M21.5 2.5 10.3 13.2" />
        </svg>
      );
    case 'volume':
      return (
        <svg {...common}>
          <path d="M11 5 6.5 9H3v6h3.5L11 19Z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      );
    case 'volume-off':
      return (
        <svg {...common}>
          <path d="M11 5 6.5 9H3v6h3.5L11 19Z" />
          <path d="m16 9 5 6M21 9l-5 6" />
        </svg>
      );
    case 'expand':
      return (
        <svg {...common}>
          <path d="M8 3H4a1 1 0 0 0-1 1v4M16 3h4a1 1 0 0 1 1 1v4M21 16v4a1 1 0 0 1-1 1h-4M3 16v4a1 1 0 0 0 1 1h4" />
        </svg>
      );
    case 'shrink':
      return (
        <svg {...common}>
          <path d="M3 8h4a1 1 0 0 0 1-1V3M21 8h-4a1 1 0 0 1-1-1V3M16 21v-4a1 1 0 0 1 1-1h4M8 21v-4a1 1 0 0 0-1-1H3" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...common}>
          <path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1" />
          <path d="M20.5 3.5V9H15" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="m18 6-12 12M6 6l12 12" />
        </svg>
      );
    case 'back-10':
      return (
        <svg {...common}>
          <path d="M3.5 9.5h5V4.5" />
          <path d="M4.2 9.2a8.5 8.5 0 1 1-1 5.3" />
          <text x="12" y="16" textAnchor="middle" fontSize="7.5" fill="currentColor" stroke="none">
            10
          </text>
        </svg>
      );
    case 'forward-10':
      return (
        <svg {...common}>
          <path d="M20.5 9.5h-5V4.5" />
          <path d="M19.8 9.2a8.5 8.5 0 1 0 1 5.3" />
          <text x="12" y="16" textAnchor="middle" fontSize="7.5" fill="currentColor" stroke="none">
            10
          </text>
        </svg>
      );
    case 'restart':
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 3-6.7" />
          <path d="M3 3.5V9h5.5" />
        </svg>
      );
  }
}
