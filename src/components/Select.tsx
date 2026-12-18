import type { ReactNode, SelectHTMLAttributes } from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string;
  children: ReactNode;
}

/** Native select styled to match the compact IDE chrome. */
export function Select({ wrapperClassName, className, children, ...rest }: SelectProps) {
  return (
    <span className={clsx('select-wrap', wrapperClassName)}>
      <select className={clsx('select-native', className)} {...rest}>
        {children}
      </select>
      <ChevronDown size={12} className="select-chevron" aria-hidden="true" />
    </span>
  );
}
