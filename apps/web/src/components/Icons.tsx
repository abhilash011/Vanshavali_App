import type { SVGProps } from 'react';
import icons from '../../../../packages/icons/icons.json';

export type IconName = keyof typeof icons;

type IconProps = {
  name: IconName;
  size?: number;
} & Pick<SVGProps<SVGSVGElement>, 'className' | 'style' | 'x' | 'y'>;

export function Icon({ name, size = 24, ...props }: IconProps) {
  return (
    <svg {...props} aria-hidden="true" focusable="false" width={size} height={size}
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {icons[name].map((path) => <path key={path} d={path} />)}
    </svg>
  );
}
