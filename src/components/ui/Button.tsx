import type { ComponentPropsWithRef } from 'react';
import { cx } from '../../lib/cx';

type ButtonVariant = 'primary' | 'danger' | 'secondary' | 'ghost';

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-ai-fill font-medium text-on-ai-fill hover:bg-ai-fill-hover',
  // 元に戻せない操作（ライトでは濃い赤に白い文字、ダークでは薄い赤に暗い文字）
  danger: 'bg-red-700 font-medium text-on-ai hover:bg-red-700/90',
  secondary: 'border border-line bg-paper-raised text-ink hover:bg-paper-sunken',
  ghost: 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
};

export function Button({ variant = 'secondary', className, type, ...props }: ButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      className={cx(
        'inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
