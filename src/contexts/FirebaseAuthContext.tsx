import React, {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  LEY_1581_CONSENT_VERSION,
  maskPlateForAudit,
  type IntegralVehicleDossier,
} from '../utils/vehicleLookupLogic';

const DEVICE_SESSION_KEY = 'nomelavo_secure_device_session_v1';

function getOrCreateDeviceSessionId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_SESSION_KEY, created);
    return created;
  } catch {
    return 'nml_session_fallback_9900aabb';
  }
}

export interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  deviceSessionId: string;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  syncDossierToFirestore: (dossier: IntegralVehicleDossier, isPrimary?: boolean) => Promise<void>;
  purgeFirestoreUserData: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export const FirebaseAuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deviceSessionId] = useState<string>(() => getOrCreateDeviceSessionId());

  const ensureFirestoreUserProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) return;
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      const safeName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Conductor')
        .trim()
        .slice(0, 80);
      if (!snap.exists()) {
        await setDoc(userRef, {
          ownerId: firebaseUser.uid,
          displayName: safeName || 'Conductor',
          city: 'bogota',
          habeasDataAccepted: true,
          reminderLeadDays: [30, 15, 7, 3, 1],
          pushEnabled: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      } catch {
        // Keep app usable even if Firestore profile creation is temporarily blocked
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureFirestoreUserProfile(nextUser);
      }
    });
    return () => unsubscribe();
  }, [ensureFirestoreUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        await ensureFirestoreUserProfile(result.user);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No fue posible iniciar sesión con Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('No se pudo completar el acceso con Google. Verifica que los popups estén permitidos.');
      }
    } finally {
      setSigningIn(false);
    }
  }, [ensureFirestoreUserProfile]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch {
      setAuthError('Error al cerrar sesión.');
    }
  }, []);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'X-NML-Session-Id': deviceSessionId,
    };
    const current = auth.currentUser;
    if (current) {
      try {
        const token = await current.getIdToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      } catch {
        // Fallback safely to device session header if token refresh fails offline
      }
    }
    return headers;
  }, [deviceSessionId]);

  const syncDossierToFirestore = useCallback(
    async (dossier: IntegralVehicleDossier, isPrimary = false) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;

      await ensureFirestoreUserProfile(current);

      const firestoreClass = dossier.vehicleCategory;
      const vehiclePath = `users/${current.uid}/vehicles/${dossier.id}`;
      const vehicleRef = doc(db, 'users', current.uid, 'vehicles', dossier.id);

      try {
        const snap = await getDoc(vehicleRef);
        const baseFields: Record<string, unknown> = {
          vehicleClass: firestoreClass,
          cityCode: dossier.cityCode.slice(0, 32),
          maskedOwnerDoc: dossier.maskedOwnerDoc.slice(0, 32),
          isPrimary,
          lastLookupAt: dossier.lastUpdatedAt.slice(0, 40),
          updatedAt: serverTimestamp(),
        };
        if (dossier.runt.brand) baseFields.brand = dossier.runt.brand.slice(0, 60);
        if (dossier.runt.line) baseFields.model = dossier.runt.line.slice(0, 60);
        if (dossier.soat.expiryDate) baseFields.soatExpiryDate = dossier.soat.expiryDate.slice(0, 10);
        if (dossier.tecnomecanica.expiryDate) {
          baseFields.rtmExpiryDate = dossier.tecnomecanica.expiryDate.slice(0, 10);
        }

        if (snap.exists()) {
          await updateDoc(vehicleRef, baseFields);
        } else {
          await setDoc(vehicleRef, {
            ownerId: current.uid,
            plate: dossier.plate,
            ...baseFields,
            createdAt: serverTimestamp(),
          });
        }

        const auditId = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        const auditRef = doc(db, 'users', current.uid, 'lookupAudits', auditId);
        await setDoc(auditRef, {
          ownerId: current.uid,
          maskedPlate: maskPlateForAudit(dossier.plate).slice(0, 16),
          maskedOwnerDoc: dossier.maskedOwnerDoc.slice(0, 32),
          sourcesCount: Math.max(1, Math.min(20, dossier.providers.length)),
          consentVersion: LEY_1581_CONSENT_VERSION,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, vehiclePath);
        } catch {
          // Non-fatal sync fallback; backend API remains authoritative
        }
      }
    },
    [ensureFirestoreUserProfile]
  );

  const purgeFirestoreUserData = useCallback(async () => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    const subcollections = ['vehicles', 'notifications', 'lookupAudits'] as const;
    for (const sub of subcollections) {
      const colPath = `users/${current.uid}/${sub}`;
      try {
        const snap = await getDocs(collection(db, 'users', current.uid, sub));
        await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.DELETE, colPath);
        } catch {
          // Continue deleting other subcollections
        }
      }
    }
  }, []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      signingIn,
      authError,
      deviceSessionId,
      signInWithGoogle,
      signOutUser,
      getAuthHeaders,
      syncDossierToFirestore,
      purgeFirestoreUserData,
    }),
    [
      user,
      authReady,
      signingIn,
      authError,
      deviceSessionId,
      signInWithGoogle,
      signOutUser,
      getAuthHeaders,
      syncDossierToFirestore,
      purgeFirestoreUserData,
    ]
  );

  return <FirebaseAuthContext.Provider value={value}>{children}</FirebaseAuthContext.Provider>;
};

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocurrió un error inesperado al cargar el módulo.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950 text-white">
          <div className="max-w-md w-full rounded-3xl liquid-glass-panel p-6 space-y-4 text-center">
            <h2 className="text-lg font-extrabold font-display">
              Recuperación automática · No Me Lavo
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Detectamos una interrupción temporal en la interfaz. Tus datos locales del garaje
              siguen protegidos.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
