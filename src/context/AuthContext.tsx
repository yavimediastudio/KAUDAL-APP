import {
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { auth, googleProvider } from '../lib/firebase';
import {
  deleteAllUserFirestoreData,
  ensureUserProfileAndSeed,
} from '../services/financeService';
import { clearCaptureMediaForUser } from '../utils/captureVaultDb';
import { clearPinCode } from '../utils/pinLock';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  initializingProfile: boolean;
  signingIn: boolean;
  authError: string | null;
  profileError: Error | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  deleteAccountPermanently: () => Promise<void>;
  retryProfileInit: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const RECENT_LOGIN_MAX_AGE_MS = 4 * 60 * 1000;

function clearLocalUserCaches(userId: string): void {
  clearPinCode(userId);
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.includes(userId)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [initializingProfile, setInitializingProfile] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<Error | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    void getRedirectResult(auth).catch(() => undefined);
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setInitializingProfile(false);
        setProfileError(null);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setInitializingProfile(true);
    setProfileError(null);

    ensureUserProfileAndSeed(user)
      .then(() => {
        if (!cancelled) {
          setInitializingProfile(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setInitializingProfile(false);
          setProfileError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, retryTick]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const isTopLevelWindow =
        typeof window !== 'undefined' && window.self === window.top;

      if (
        isTopLevelWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          setAuthError('No pudimos completar el acceso con Google en este navegador.');
          return;
        }
      }

      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Se cerró la ventana de acceso antes de completar el inicio de sesión.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Tu navegador bloqueó la ventana emergente. Permite ventanas emergentes para continuar.');
      } else if (code === 'auth/unauthorized-domain') {
        const currentHost =
          typeof window !== 'undefined' && window.location.hostname
            ? window.location.hostname
            : '';
        setAuthError(
          currentHost
            ? `El dominio "${currentHost}" aún no está autorizado en Firebase Authentication. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.`
            : 'Este dominio aún no está autorizado en Firebase Authentication. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.',
        );
      } else {
        setAuthError('No pudimos iniciar sesión con Google. Intenta nuevamente.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const deleteAccountPermanently = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Tu sesión ya no está activa. Inicia sesión nuevamente.');
    }

    const uid = currentUser.uid;
    const lastSignInMs = currentUser.metadata.lastSignInTime
      ? Date.parse(currentUser.metadata.lastSignInTime)
      : NaN;
    const needsRecentReauth =
      !Number.isFinite(lastSignInMs) ||
      Date.now() - lastSignInMs > RECENT_LOGIN_MAX_AGE_MS;

    const verifyGoogleIdentity = async () => {
      try {
        await reauthenticateWithPopup(currentUser, googleProvider);
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request'
        ) {
          throw new Error(
            'Se canceló la verificación con Google. Tu cuenta y tus datos siguen intactos.',
          );
        }
        if (code === 'auth/popup-blocked') {
          throw new Error(
            'Tu navegador bloqueó la ventana de verificación de Google. Permite ventanas emergentes o cierra sesión y vuelve a entrar antes de eliminar tu cuenta.',
          );
        }
        if (code === 'auth/user-mismatch') {
          throw new Error(
            'Debes confirmar con la misma cuenta de Google con la que iniciaste sesión.',
          );
        }
        throw new Error(
          'No pudimos confirmar tu identidad con Google. Cierra sesión, vuelve a entrar e intenta de nuevo.',
        );
      }
    };

    // Re-authenticate BEFORE deleting any Firestore data so cancelling never leaves partial state.
    if (needsRecentReauth) {
      await verifyGoogleIdentity();
    }

    await deleteAllUserFirestoreData(uid);
    await clearCaptureMediaForUser(uid);
    clearLocalUserCaches(uid);

    try {
      await deleteUser(currentUser);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        await verifyGoogleIdentity();
        await deleteUser(currentUser);
      } else {
        throw new Error(
          'Tus datos financieros fueron borrados, pero no pudimos eliminar el acceso de Google. Cierra sesión, vuelve a entrar e intenta una vez más.',
        );
      }
    }
  }, []);

  const retryProfileInit = useCallback(() => {
    setRetryTick((prev) => prev + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        initializingProfile,
        signingIn,
        authError,
        profileError,
        signInWithGoogle,
        signOutUser,
        deleteAccountPermanently,
        retryProfileInit,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}
