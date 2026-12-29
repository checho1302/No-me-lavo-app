import React from 'react';
import { Loader2 } from 'lucide-react';
import type { AuthProviderKind } from '../../utils/authErrorMessages';

export const GoogleBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.18 7.18 0 0 1-10.7-3.77H1.38v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.38 14.32a7.21 7.21 0 0 1 0-4.64V6.59H1.38a12.01 12.01 0 0 0 0 10.82l4-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.38 6.59l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
    />
  </svg>
);

export const AppleBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M16.37 12.7c-.02-2.17 1.77-3.22 1.85-3.27-1.01-1.48-2.58-1.68-3.14-1.7-1.34-.14-2.62.79-3.3.79-.68 0-1.74-.77-2.86-.75-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.74 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.87.69 1.19-.02 1.94-1.07 2.66-2.13.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.36-.91-2.38-3.58ZM14.2 6.32c.61-.74 1.02-1.77.91-2.8-.88.04-1.95.59-2.58 1.32-.56.65-1.06 1.7-.92 2.7.98.08 1.98-.5 2.59-1.22Z" />
  </svg>
);

export interface SocialAuthButtonsProps {
  signingInProvider: AuthProviderKind | null;
  onSignInGoogle: () => void;
  onSignInApple: () => void;
  authError?: string | null;
  compact?: boolean;
  testIdPrefix?: string;
}

export const SocialAuthButtons: React.FC<SocialAuthButtonsProps> = ({
  signingInProvider,
  onSignInGoogle,
  onSignInApple,
  authError,
  compact = false,
  testIdPrefix = 'auth',
}) => {
  const isBusy = signingInProvider !== null;

  return (
    <div className="space-y-2.5">
      <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'}>
        <button
          type="button"
          data-testid={`${testIdPrefix}-google-btn`}
          disabled={isBusy}
          onClick={onSignInGoogle}
          className="min-h-[44px] px-4 rounded-full bg-white hover:bg-[#F7F8FA] active:scale-[0.985] disabled:opacity-60 border border-black/10 text-[#1F2329] text-[13px] font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.06)] inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
        >
          {signingInProvider === 'google' ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
          ) : (
            <GoogleBrandIcon className="w-[17px] h-[17px] shrink-0" />
          )}
          <span>{compact ? 'Google' : 'Continuar con Google'}</span>
        </button>

        <button
          type="button"
          data-testid={`${testIdPrefix}-apple-btn`}
          disabled={isBusy}
          onClick={onSignInApple}
          className="min-h-[44px] px-4 rounded-full bg-[#111111] hover:bg-[#222222] dark:bg-[#0D0F12] dark:hover:bg-[#181B20] dark:border dark:border-white/20 active:scale-[0.985] disabled:opacity-60 text-white text-[13px] font-semibold shadow-[0_3px_10px_rgba(0,0,0,0.2)] inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
        >
          {signingInProvider === 'apple' ? (
            <Loader2 className="w-4 h-4 animate-spin text-white" />
          ) : (
            <AppleBrandIcon className="w-[17px] h-[17px] shrink-0 -mt-0.5" />
          )}
          <span>{compact ? 'Apple' : 'Continuar con Apple'}</span>
        </button>
      </div>

      {authError && (
        <p
          role="alert"
          data-testid={`${testIdPrefix}-error`}
          className="rounded-[12px] bg-[#FEF2F2] dark:bg-rose-950/60 border border-[#FECACA] dark:border-rose-500/40 px-3 py-2 text-[11.5px] leading-snug text-[#B91C1C] dark:text-rose-200"
        >
          {authError}
        </p>
      )}
    </div>
  );
};
