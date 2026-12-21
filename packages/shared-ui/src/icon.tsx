import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

export type { IconSvgElement };

/** The one way to show an icon. It is always decoration: the words beside it carry the meaning. */
export function Icon({
  icon,
  size = 18,
  className = '',
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      // Small icons need a heavier line to match the text.
      strokeWidth={size <= 16 ? 2 : 1.75}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    />
  );
}
