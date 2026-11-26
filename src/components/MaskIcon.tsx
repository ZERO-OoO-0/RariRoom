/**
 * 主站仓库里的掩膜图标。颜色由 currentColor 决定，尺寸由 CSS 决定。
 */

export type MaskIconName =
  | 'house'
  | 'book'
  | 'add'
  | 'chat-dots_new'
  | 'person-circle'
  | 'person'
  | 'gear'
  | 'link'
  | 'arrow-left'
  | 'box-arrow-right'
  | 'trash-fill'
  | 'calendar-check'
  | 'star-fill'
  | 'fish'
  | 'eye-fill';

export default function MaskIcon({
  name,
  label,
  className = '',
}: {
  name: MaskIconName;
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={`icon icon-${name} ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
