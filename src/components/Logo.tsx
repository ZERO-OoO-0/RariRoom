/**
 * RariRoom 的放映机标识。
 *
 * 左侧是胶片放映机，右侧光锥里重新绘制了聪明山的四块图形：
 * 蓝圆、红圆、黄三角、青方块，位置与颜色沿用主站 siteLogo 的比例。
 * 全部是矢量路径，不引外部图片，也不使用 emoji。
 */

export function LogoMark({
  size = 30,
  className = '',
  title,
}: {
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 72 72"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="rr-beam" x1="36" y1="36" x2="72" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#23A5FF" stopOpacity=".55" />
          <stop offset="1" stopColor="#23A5FF" stopOpacity=".04" />
        </linearGradient>
        <radialGradient id="rr-lamp" cx="0" cy="0" r="1" gradientTransform="translate(34 37) rotate(90) scale(9)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8ED0FF" stopOpacity=".7" />
          <stop offset="1" stopColor="#8ED0FF" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path d="M30 31 71 2v58L30 43Z" fill="url(#rr-beam)" />
      <circle cx="35" cy="37" r="9" fill="url(#rr-lamp)" />

      <g stroke="#CBD5E1" strokeWidth="1.6" fill="#21252A">
        <circle cx="16" cy="16" r="7.6" />
        <circle cx="31" cy="10.5" r="5.6" />
      </g>
      <g fill="#94A3B8">
        <circle cx="16" cy="16" r="2.2" />
        <circle cx="31" cy="10.5" r="1.8" />
        <circle cx="16" cy="10.2" r="1.1" />
        <circle cx="21.8" cy="16" r="1.1" />
        <circle cx="16" cy="21.8" r="1.1" />
        <circle cx="10.2" cy="16" r="1.1" />
        <circle cx="31" cy="6.4" r=".9" />
        <circle cx="35" cy="10.5" r=".9" />
        <circle cx="31" cy="14.6" r=".9" />
        <circle cx="27" cy="10.5" r=".9" />
      </g>
      <path d="M16 23.5V29M31 16.5V28" stroke="#64748B" strokeWidth="1.4" />

      <rect x="2.5" y="27.5" width="29" height="18" rx="4.5" fill="#2A3341" stroke="#CBD5E1" strokeWidth="1.4" />
      <path d="M7 32h7M7 35.5h7M7 39h7" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="18" y="30.5" width="6.5" height="6.5" rx="1" fill="#11161D" stroke="#94A3B8" strokeWidth="1" />
      <path d="M31.5 33.5h4.6l3 3.2v4.6l-3 3.2h-4.6Z" fill="#0E1319" stroke="#94A3B8" strokeWidth="1.2" />

      {/* 聪明山四块图形按主站 siteLogo 的 200×200 坐标整组缩放，相对位置与大小保持原样 */}
      <g transform="translate(36 12) scale(0.2)">
        <circle cx="67.5" cy="72.5" r="47" fill="#63BCFC" />
        <circle cx="149" cy="48" r="22.5" fill="#FB797C" />
        <path d="M135 86 168 144H102Z" fill="#FFDB6F" />
        <rect x="46" y="135" width="46" height="46" fill="#36CEBC" />
      </g>
    </svg>
  );
}

export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="brand">
      <LogoMark size={size} className="brand__mark" />
      <span className="brand__latin">RariRoom</span>
      <span className="brand__chinese">放映厅</span>
    </span>
  );
}

/** 只有聪明山四块图形，用于银幕中央等需要大尺寸展示的地方。 */
export function MountainMark({
  size = 120,
  className = '',
  title,
}: {
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="67.5" cy="72.5" r="47" fill="#63BCFC" />
      <circle cx="149" cy="48" r="22.5" fill="#FB797C" />
      <path d="M135 86 168 144H102Z" fill="#FFDB6F" />
      <rect x="46" y="135" width="46" height="46" fill="#36CEBC" />
    </svg>
  );
}
