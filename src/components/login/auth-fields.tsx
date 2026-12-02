'use client';

import React from 'react';
import { IconCheck, IconEye, IconEyeSlash } from '@/components/icons';

export type ProgramOption = { code: string; name: string };
export type SectionOption = { program_code: string; year_level: number; name: string };

export const DEFAULT_PROGRAM_OPTIONS: ProgramOption[] = [
  { code: 'BSCE', name: 'Bachelor of Science in Civil Engineering' },
  { code: 'BSIT', name: 'Bachelor of Science in Information Technology' },
  { code: 'BSCS', name: 'Bachelor of Science in Computer Science' },
  { code: 'BSIS', name: 'Bachelor of Science in Information Systems' },
  { code: 'BSIndT-CT', name: 'Bachelor of Science in Industrial Technology — Major in Civil Technology' },
  { code: 'BSIndT-ET', name: 'Bachelor of Science in Industrial Technology — Major in Electrical Technology' },
];

export function AuthPasswordField({
  mode,
  password,
  showPassword,
  touched,
  isPasswordValid,
  onChange,
  onBlur,
  onToggleShow,
  onForgot,
}: {
  mode: 'login' | 'signup' | 'forgot';
  password: string;
  showPassword: boolean;
  touched: boolean;
  isPasswordValid: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
  onToggleShow: () => void;
  onForgot: () => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="label !mb-0" htmlFor="passwordInput">
          {mode === 'forgot' ? 'New Password' : 'Password'}{' '}
          <span className="text-negative" aria-hidden="true">*</span>
        </label>
        {mode === 'login' ? (
          <button
            type="button"
            onClick={onForgot}
            className="rounded-md px-1.5 py-0.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            Forgot password?
          </button>
        ) : (
          <span
            id="password-hint"
            className={`inline-flex items-center gap-1 text-xs ${
              password.length >= 8
                ? 'font-medium text-positive'
                : touched
                ? 'text-negative'
                : 'text-zinc-600'
            }`}
          >
            <IconCheck className="h-3.5 w-3.5 shrink-0" />
            <span>8+ characters</span>
          </span>
        )}
      </div>

      <div className="relative">
        <input
          id="passwordInput"
          type={showPassword ? 'text' : 'password'}
          className={`input pr-12 ${
            touched && !isPasswordValid
              ? 'border-negative focus:border-negative focus:ring-negative/25'
              : ''
          }`}
          placeholder={
            mode === 'signup' || mode === 'forgot' ? 'At least 8 characters' : 'Enter password'
          }
          value={password}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={touched && !isPasswordValid}
          aria-describedby={
            mode === 'signup' || mode === 'forgot'
              ? 'password-hint'
              : touched && !isPasswordValid
              ? 'password-error'
              : undefined
          }
          required
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        />
        <button
          type="button"
          onClick={onToggleShow}
          className="absolute right-0.5 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:text-foreground"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
        >
          {showPassword ? <IconEyeSlash className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
        </button>
      </div>

      {touched && !isPasswordValid && mode === 'login' && (
        <p id="password-error" className="mt-1.5 text-xs text-negative">
          Enter your password.
        </p>
      )}
    </div>
  );
}
