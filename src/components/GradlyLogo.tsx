/**
 * Official Gradly brand logo component using the exact attached image assets.
 * Preserves original aspect ratios, colours, and artwork without modification.
 */

const LOGO_LIGHT = '/assets/aistudio/Gradly___Light_005455ae.png';
const LOGO_DARK = '/assets/aistudio/Gradly___Dark_effa053b.png';
const LOGO_SYMBOL = '/assets/aistudio/Gradly_symbol_2x_941e3abf.png';

interface GradlyLogoProps {
  variant?: 'lockup' | 'symbol';
  className?: string;
  heightClass?: string;
}

export function GradlyLogo({
  variant = 'lockup',
  className = '',
  heightClass,
}: GradlyLogoProps) {
  if (variant === 'symbol') {
    return (
      <img
        src={LOGO_SYMBOL}
        alt="Gradly"
        draggable={false}
        className={`w-auto object-contain select-none shrink-0 ${heightClass ?? 'h-6'} ${className}`}
      />
    );
  }

  const h = heightClass ?? 'h-8';

  return (
    <span className={`inline-flex items-center shrink-0 ${className}`}>
      <img
        src={LOGO_LIGHT}
        alt="Gradly"
        draggable={false}
        className={`${h} w-auto object-contain select-none rounded-md dark:hidden`}
      />
      <img
        src={LOGO_DARK}
        alt="Gradly"
        draggable={false}
        className={`${h} w-auto object-contain select-none rounded-md hidden dark:block`}
      />
    </span>
  );
}
