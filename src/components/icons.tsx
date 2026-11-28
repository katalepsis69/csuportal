/**
 * Icon contract (v2): lucide-react re-exports under the legacy Icon* names so
 * page markup never changes. Decorative by default (aria-hidden).
 */
import type { ComponentType, SVGProps } from 'react';
import { BadgeCheck, ClipboardList, Hourglass } from 'lucide-react';

type IconProps = { className?: string };
type LucideIcon = ComponentType<SVGProps<SVGSVGElement> & { className?: string }>;

function wrap(Icon: LucideIcon) {
  return function IconShim({ className = 'h-5 w-5' }: IconProps) {
    return <Icon className={className} aria-hidden />;
  };
}

export const IconClipboardText = wrap(ClipboardList);
export const IconHourglass = wrap(Hourglass);
export const IconSealCheck = wrap(BadgeCheck);
