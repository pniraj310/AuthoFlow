import React, { useEffect, useRef, useState } from 'react';
import { AuthService } from '../../services/authService';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              logo_alignment?: 'left' | 'center';
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

interface GoogleSignInButtonProps {
  mode?: 'login' | 'register';
  onCredential: (credential: string) => Promise<void>;
  onError: (message: string) => void;
  disabled?: boolean;
  loading?: boolean;
}

type GsiState = 'initializing' | 'ready' | 'unavailable';

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GSI_LOAD_TIMEOUT_MS = 8000;
let gsiScriptPromise: Promise<void> | null = null;

function loadGoogleGsiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment.'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gsiScriptPromise) {
    return gsiScriptPromise;
  }

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (timeoutTimer !== null) window.clearTimeout(timeoutTimer);
    };

    const finishSuccess = () => {
      if (settled) return;
      if (window.google?.accounts?.id) {
        settled = true;
        cleanup();
        resolve();
      }
    };

    const finishFailure = (reason: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      gsiScriptPromise = null;
      reject(new Error(reason));
    };

    let script = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => {
      if (window.google?.accounts?.id) {
        finishSuccess();
      }
    };

    const onError = () => {
      console.warn('[AuthFlow Google Sign-In] Failed to load Google Identity Services script.');
      finishFailure(
        'Google Sign-In is temporarily unavailable. Please check your internet connection or use email sign-in.'
      );
    };

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });

    pollTimer = window.setInterval(() => {
      if (window.google?.accounts?.id) {
        finishSuccess();
      }
    }, 50);

    timeoutTimer = window.setTimeout(() => {
      if (window.google?.accounts?.id) {
        finishSuccess();
      } else {
        console.warn('[AuthFlow Google Sign-In] Timed out loading Google Identity Services script.');
        finishFailure(
          'Google Sign-In took too long to load. Please try again or use email sign-in.'
        );
      }
    }, GSI_LOAD_TIMEOUT_MS);
  });

  return gsiScriptPromise;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  mode = 'login',
  onCredential,
  onError,
  disabled = false,
  loading = false
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const gsiContainerRef = useRef<HTMLDivElement | null>(null);
  const initializedClientIdRef = useRef<string | null>(null);
  const callbackRef = useRef(onCredential);
  const errorRef = useRef(onError);
  const disabledRef = useRef(disabled || loading);
  const submittingRef = useRef(false);
  callbackRef.current = onCredential;
  errorRef.current = onError;
  disabledRef.current = disabled || loading;

  const initialEnvClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || null;
  const [clientId, setClientId] = useState<string | null>(initialEnvClientId);
  const [configLoaded, setConfigLoaded] = useState<boolean>(Boolean(initialEnvClientId));
  const [buttonWidth, setButtonWidth] = useState<number>(360);
  const [gsiState, setGsiState] = useState<GsiState>('initializing');
  const [initFailureReason, setInitFailureReason] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    AuthService.getAuthConfig()
      .then((cfg) => {
        if (!active) return;
        const resolved = cfg.googleClientId?.trim() || initialEnvClientId || null;
        setClientId(resolved);
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [initialEnvClientId]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const updateWidth = () => {
      const measured = el.clientWidth || 360;
      const next = Math.min(400, Math.max(220, Math.floor(measured)));
      setButtonWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!configLoaded && !clientId) {
      return;
    }

    if (configLoaded && !clientId) {
      setGsiState('unavailable');
      console.warn('[AuthFlow Google Sign-In] GOOGLE_CLIENT_ID is not configured.');
      setInitFailureReason('Google Sign-In is currently unavailable. Please sign in with your email address.');
      return;
    }

    if (!clientId) return;

    let active = true;

    loadGoogleGsiScript()
      .then(() => {
        if (!active) return;
        const container = gsiContainerRef.current;
        const gsiId = window.google?.accounts?.id;
        if (!container || !gsiId) {
          throw new Error('Google Sign-In failed to initialize in the browser.');
        }

        if (initializedClientIdRef.current !== clientId) {
          gsiId.initialize({
            client_id: clientId,
            callback: (response) => {
              if (disabledRef.current || submittingRef.current) return;
              if (response?.credential) {
                submittingRef.current = true;
                void Promise.resolve(callbackRef.current(response.credential)).finally(() => {
                  submittingRef.current = false;
                });
              } else {
                errorRef.current('We could not verify your Google sign-in. Please try again.');
              }
            },
            auto_select: false,
            cancel_on_tap_outside: true
          });
          initializedClientIdRef.current = clientId;
        }

        container.innerHTML = '';
        gsiId.renderButton(container, {
          theme: 'outline',
          size: 'large',
          text: mode === 'register' ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: buttonWidth
        });

        if (container.childElementCount === 0) {
          const origin = typeof window !== 'undefined' ? window.location.origin : 'current origin';
          console.warn(`[AuthFlow Google Sign-In] Button failed to render for origin: ${origin}. Verify Authorized JavaScript origins.`);
          throw new Error(
            'Google Sign-In is temporarily unavailable on this page. Please try again or use email sign-in.'
          );
        }

        setGsiState('ready');
        setInitFailureReason(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to initialize Google Sign-In. Please check your network or browser settings.';
        setGsiState('unavailable');
        setInitFailureReason(message);
      });

    return () => {
      active = false;
    };
  }, [clientId, configLoaded, buttonWidth, mode, retryTick]);

  const label = mode === 'register' ? 'Sign up with Google' : 'Continue with Google';

  const handleFallbackClick = () => {
    if (disabled || loading) return;
    if (!clientId) {
      errorRef.current('Google Sign-In is currently unavailable. Please sign in with your email address.');
      return;
    }
    if (gsiState === 'unavailable') {
      setGsiState('initializing');
      setInitFailureReason(null);
      setRetryTick((prev) => prev + 1);
      errorRef.current(
        initFailureReason || 'Google Sign-In is currently unavailable. Trying again...'
      );
      return;
    }
    errorRef.current('Google Sign-In is getting ready. Please wait a moment and try again.');
  };

  const isBlocked = disabled || loading;

  return (
    <div
      ref={wrapperRef}
      aria-busy={loading}
      className={`relative w-full min-h-[44px] flex items-center justify-center ${
        isBlocked ? 'pointer-events-none' : ''
      }`}
    >
      <div
        ref={gsiContainerRef}
        className={
          gsiState === 'ready'
            ? `w-full flex justify-center min-h-[44px] ${loading ? 'opacity-40' : disabled ? 'opacity-50' : ''}`
            : 'absolute inset-0 opacity-0 pointer-events-none overflow-hidden'
        }
      />

      {loading && (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-white/90 border border-slate-200 text-xs font-semibold text-slate-700"
        >
          <div className="w-4 h-4 border-2 border-teal-600/30 border-t-teal-600 rounded-full animate-spin" />
          <span>{mode === 'register' ? 'Setting up your account...' : 'Signing in with Google...'}</span>
        </div>
      )}

      {!loading && gsiState !== 'ready' && (
        <button
          type="button"
          onClick={handleFallbackClick}
          disabled={isBlocked}
          className="w-full h-11 flex items-center justify-center gap-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-700 text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
        >
          <GoogleIcon />
          <span>{label}</span>
        </button>
      )}
    </div>
  );
};

const GoogleIcon: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);
