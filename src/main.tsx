import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { FirebaseAuthProvider, FirebaseErrorBoundary } from './contexts/FirebaseAuthContext.tsx';
import './index.css';

function markGoogleMapsUnavailable(): void {
  (window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded = true;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

// Clear any stale previous session lock so Google Maps is always attempted first on fresh load
try {
  sessionStorage.removeItem('nomelavo_gmp_quota_ts');
} catch {
  // ignore storage restrictions
}

// Synchronously hydrate saved Claro / Oscuro theme before first paint
try {
  const rawPrefs = localStorage.getItem('nomelavo_prefs_v2');
  const parsed = rawPrefs ? (JSON.parse(rawPrefs) as { theme?: string }) : null;
  const isDark = parsed?.theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
} catch {
  // ignore storage restrictions
}

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  markGoogleMapsUnavailable();
};

// Catch runtime Google Maps quota/key errors immediately so watermarked error dialogs never block the map
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const msg = args.map((a) => String(a)).join(' ');
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('InvalidKeyMapError')
  ) {
    markGoogleMapsUnavailable();
    return;
  }
  origConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <FirebaseAuthProvider>
      <App />
    </FirebaseAuthProvider>
  </FirebaseErrorBoundary>
);
