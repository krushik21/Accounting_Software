'use client';

import { Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function parseOptions(children: React.ReactNode): ParsedOption[] {
  const options: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'option') {
      const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement>;
      const rawValue =
        props.value !== undefined ? String(props.value) : String(props.children ?? '');
      const label =
        typeof props.children === 'string' || typeof props.children === 'number'
          ? String(props.children)
          : React.Children.toArray(props.children)
              .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
              .join('');
      options.push({
        value: rawValue,
        label: label || rawValue,
        disabled: props.disabled,
      });
    }
  });
  return options;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      onChange,
      onBlur,
      disabled,
      id,
      name,
      'aria-label': ariaLabel,
      ...rest
    },
    forwardedRef,
  ) => {
    const [open, setOpen] = React.useState(false);
    const [uncontrolledValue, setUncontrolledValue] = React.useState<string>(() =>
      defaultValue !== undefined ? String(defaultValue) : '',
    );
    const listboxId = React.useId();

    const containerRef = React.useRef<HTMLDivElement>(null);
    const selectRef = React.useRef<HTMLSelectElement | null>(null);

    const options = React.useMemo(() => parseOptions(children), [children]);

    const setMergedRef = React.useCallback(
      (node: HTMLSelectElement | null) => {
        selectRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
        if (node && value === undefined && node.value !== uncontrolledValue) {
          setUncontrolledValue(node.value);
        }
      },
      [forwardedRef, value, uncontrolledValue],
    );

    // Sync display when react-hook-form reset() mutates selectRef.current.value directly.
    React.useLayoutEffect(() => {
      if (value !== undefined || !selectRef.current) return;
      const domVal = selectRef.current.value;
      if (domVal !== uncontrolledValue) {
        setUncontrolledValue(domVal);
      }
    }, [value, uncontrolledValue, options]);

    React.useEffect(() => {
      if (!open) return;
      const handleOutside = (event: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
          setOpen(false);
        }
      };
      const handleEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setOpen(false);
      };
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleEscape);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleEscape);
      };
    }, [open]);

    const currentValue = value !== undefined ? String(value) : uncontrolledValue;
    const selectedOption = options.find((o) => o.value === currentValue) ??
      options[0] ?? { value: '', label: '' };
    const isPlaceholder = selectedOption.value === '';

    const handleSelect = (nextValue: string) => {
      if (disabled) return;
      if (value === undefined) {
        setUncontrolledValue(nextValue);
      }
      if (selectRef.current) {
        selectRef.current.value = nextValue;
        const syntheticEvent = {
          target: selectRef.current,
          currentTarget: selectRef.current,
        } as React.ChangeEvent<HTMLSelectElement>;
        onChange?.(syntheticEvent);
      }
      setOpen(false);
    };

    return (
      <div ref={containerRef} className={cn('relative w-full', className)}>
        <select
          ref={setMergedRef}
          name={name}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          {...rest}
        >
          {children}
        </select>

        <button
          id={id}
          type="button"
          role="combobox"
          aria-controls={listboxId}
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-sm shadow-2xs transition-colors focus-visible:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60',
            isPlaceholder ? 'text-slate-400' : 'text-slate-900',
          )}
        >
          <span className="truncate">{selectedOption.label}</span>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150',
              open && 'rotate-180 text-blue-600',
            )}
          />
        </button>

        {open ? (
          <div
            id={listboxId}
            role="listbox"
            className="absolute left-0 z-50 mt-1.5 max-h-60 w-full min-w-28 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
          >
            {options.map((opt) => {
              const isSelected = opt.value === currentValue;
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => handleSelect(opt.value)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    isSelected
                      ? 'bg-blue-50 font-medium text-blue-700'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  },
);
Select.displayName = 'Select';
