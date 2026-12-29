export type AuthProviderKind = 'google' | 'apple';

export interface FormattedAuthError {
  shouldDisplay: boolean;
  message: string;
  needsConsoleEnablement?: boolean;
}

/**
 * Extracts a Firebase Auth error code safely from unknown thrown values.
 */
export function extractFirebaseAuthCode(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code.toLowerCase();
  }
  if (error instanceof Error) {
    const match = error.message.match(/auth\/[a-z0-9-]+/i);
    if (match) return match[0].toLowerCase();
    if (/OPERATION_NOT_ALLOWED/i.test(error.message)) {
      return 'auth/operation-not-allowed';
    }
  }
  return '';
}

/**
 * Formats Firebase Auth sign-in errors into clear, actionable Spanish messages for Google and Apple.
 */
export function formatSocialAuthError(
  error: unknown,
  provider: AuthProviderKind,
  options?: { projectId?: string; callbackUrl?: string }
): FormattedAuthError {
  const code = extractFirebaseAuthCode(error);
  const providerLabel = provider === 'apple' ? 'Apple' : 'Google';
  const projectLabel = options?.projectId ? ` (${options.projectId})` : '';
  const callbackHint = options?.callbackUrl
    ? ` URL de retorno para Apple Developer: ${options.callbackUrl}`
    : '';

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return { shouldDisplay: false, message: '' };
  }

  if (code === 'auth/popup-blocked') {
    return {
      shouldDisplay: true,
      message: `Tu navegador bloqueó la ventana emergente de ${providerLabel}. Permite los popups e intenta de nuevo.`,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    if (provider === 'apple') {
      return {
        shouldDisplay: true,
        needsConsoleEnablement: true,
        message: `Falta activar Apple en Firebase Console${projectLabel}: Authentication → Sign-in method → Apple (con tu Services ID, Team ID, Key ID y llave .p8 de Apple Developer).${callbackHint}`,
      };
    }
    return {
      shouldDisplay: true,
      needsConsoleEnablement: true,
      message: `Falta activar Google en Firebase Console${projectLabel}: Authentication → Sign-in method → Google.`,
    };
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return {
      shouldDisplay: true,
      message:
        'Ya existe una cuenta registrada con ese correo usando otro método de acceso. Inicia sesión con el método anterior.',
    };
  }

  if (code === 'auth/unauthorized-domain') {
    return {
      shouldDisplay: true,
      message:
        'Este dominio aún no está autorizado en Firebase Authentication (Settings → Authorized domains).',
    };
  }

  if (code === 'auth/invalid-credential' || code === 'auth/internal-error') {
    if (provider === 'apple') {
      return {
        shouldDisplay: true,
        needsConsoleEnablement: true,
        message: `Apple rechazó las credenciales OAuth configuradas en Firebase Console${projectLabel}. Verifica el Services ID, Team ID, Key ID, llave .p8 y la URL de retorno.${callbackHint}`,
      };
    }
    return {
      shouldDisplay: true,
      message: `Error de credenciales al conectar con ${providerLabel}. Intenta nuevamente.`,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      shouldDisplay: true,
      message: 'Sin conexión a internet. Verifica tu red e intenta nuevamente.',
    };
  }

  return {
    shouldDisplay: true,
    message: `No se pudo completar el inicio de sesión con ${providerLabel}. Verifica tu conexión y que los popups estén permitidos.`,
  };
}

/**
 * Returns a clean Spanish label for the authenticated user's primary sign-in provider.
 */
export function getAuthProviderDisplayLabel(
  providerData?: Array<{ providerId?: string | null }> | null
): string {
  const ids = (providerData ?? [])
    .map((p) => p.providerId ?? '')
    .filter(Boolean);

  if (ids.includes('apple.com')) return 'Apple';
  if (ids.includes('google.com')) return 'Google';
  return 'Firebase Auth';
}
