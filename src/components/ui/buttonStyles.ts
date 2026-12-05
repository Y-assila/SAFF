import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'light' | 'inverse' | 'onLime'
export type ButtonSize = 'sm' | 'md' | 'lg'

// Brand v2: full pill, weight 800, 3 px lime focus ring (offset 3).
const base =
  'press inline-flex select-none items-center justify-center gap-2 rounded-full font-extrabold tracking-[-0.01em] ' +
  'disabled:cursor-not-allowed disabled:opacity-50 ' +
  'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-signal'

const variants: Record<ButtonVariant, string> = {
  // Lime is reserved for the primary action (brand guidelines).
  // Disabled primary turns neutral: dimmed lime reads as a different colour, not as "unavailable".
  primary: 'bg-signal text-midnight hover:bg-signal-hover active:bg-signal/85 disabled:bg-line disabled:text-muted disabled:opacity-100',
  secondary: 'border border-line bg-surface text-soft hover:border-graphite',
  ghost: 'text-soft hover:bg-surface',
  // Strong but not lime: lime stays reserved for the single next action on screen.
  light: 'bg-soft text-midnight hover:bg-soft/90 active:bg-soft/80',
  // On a lime screen (the customer's turn).
  inverse: 'bg-midnight text-soft hover:bg-midnight/90 active:bg-midnight/80',
  // Call to action inside a lime section (brand v2: midnight background, lime text).
  onLime: 'bg-midnight text-signal hover:bg-midnight/90 active:bg-midnight/80',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-11 px-4 text-sm', // 44 px: Apple's minimum touch target (the brand's 40 px small size is too small)
  md: 'h-12 px-6 text-[0.9375rem]', // 48 px, 15 px text (brand v2)
  lg: 'h-14 px-7 text-base',
}

export interface ButtonStyleOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  className?: string
}

/** Button styles, reusable for router links that must look like buttons. */
export function buttonClasses({ variant = 'primary', size = 'md', fullWidth, className }: ButtonStyleOptions = {}) {
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className)
}
