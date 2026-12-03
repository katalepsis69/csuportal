'use client';

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type SoftSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SoftSelectProps = {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  options: SoftSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  autoSubmit?: boolean;
  onValueChange?: (value: string) => void;
  'aria-label'?: string;
  className?: string;
};

/**
 * Portal-rendered soft listbox replacement for native `<select>`, keeping the
 * rounded alabaster/card surface uniform across every form and filter bar.
 */
export function SoftSelect({
  id,
  name,
  value,
  defaultValue,
  options,
  placeholder = 'Select…',
  disabled = false,
  required = false,
  autoSubmit = false,
  onValueChange,
  'aria-label': ariaLabel,
  className = '',
}: SoftSelectProps) {
  const isControlled = value !== undefined;
  const fallbackValue = defaultValue ?? options[0]?.value ?? '';
  const [uncontrolled, setUncontrolled] = useState(fallbackValue);
  const currentValue = isControlled ? value : uncontrolled;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    minWidth: number;
    maxWidth: number;
  } | null>(null);

  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  const selectedIndex = options.findIndex((o) => o.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minWidth = Math.max(rect.width, 160);
    const maxWidth = Math.min(vw - 16, Math.max(rect.width, 360));
    const clampedLeft = Math.max(8, Math.min(rect.left, vw - minWidth - 8));
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow < 220 && spaceAbove > spaceBelow) {
      setCoords({
        left: clampedLeft,
        bottom: vh - rect.top + 6,
        minWidth,
        maxWidth,
      });
    } else {
      setCoords({
        left: clampedLeft,
        top: rect.bottom + 6,
        minWidth,
        maxWidth,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  // Sync uncontrolled instances when a parent form resets (e.g. AdminForm).
  useEffect(() => {
    if (isControlled) return;
    const form = hiddenInputRef.current?.form;
    if (!form) return;
    const onReset = () => setUncontrolled(fallbackValue);
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, [fallbackValue, isControlled]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        setOpen(false);
        if (e.key === 'Escape') triggerRef.current?.focus({ preventScroll: true });
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  function openMenu() {
    if (disabled || options.length === 0) return;
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }

  function selectOption(opt: SoftSelectOption) {
    if (opt.disabled) return;
    if (!isControlled) setUncontrolled(opt.value);
    setOpen(false);
    onValueChange?.(opt.value);
    triggerRef.current?.focus({ preventScroll: true });
    if (autoSubmit) {
      requestAnimationFrame(() => {
        hiddenInputRef.current?.form?.requestSubmit();
      });
    }
  }

  function moveActive(delta: number) {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveActive(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) selectOption(opt);
    }
  }

  const menuNode =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              left: `${coords.left}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              minWidth: `${coords.minWidth}px`,
              maxWidth: `${coords.maxWidth}px`,
            }}
            className="fixed z-[70] max-h-64 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-sm"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === currentValue;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectOption(opt)}
                  className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                    opt.disabled
                      ? 'text-muted-foreground opacity-60 cursor-not-allowed'
                      : isSelected
                        ? 'bg-tint-maroon text-primary font-semibold'
                        : isActive
                          ? 'bg-muted text-foreground'
                          : 'text-foreground hover:bg-muted'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8.5 6.5 11.5 12.5 5" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={`relative ${className.includes('w-') ? 'inline-block' : 'w-full'}`}>
      {name && (
        <input
          ref={hiddenInputRef}
          type={required ? 'text' : 'hidden'}
          tabIndex={required ? -1 : undefined}
          aria-hidden={required ? true : undefined}
          required={required}
          name={name}
          value={currentValue}
          onChange={() => {}}
          className={required ? 'sr-only pointer-events-none' : undefined}
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-input bg-card px-3.5 py-2 text-left text-sm text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${className}`}
      >
        <span className={`truncate ${selectedOption ? 'text-foreground' : 'text-muted-foreground'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {menuNode}
    </div>
  );
}
