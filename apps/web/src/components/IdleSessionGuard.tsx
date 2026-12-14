import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../lib/auth.js';

export const IDLE_LAST_ACTIVE_STORAGE_KEY = 'aseb.idle-last-active-at';
export const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000;
export const DEFAULT_WARNING_WINDOW_MS = 60 * 1000;
export const DEFAULT_ACTIVITY_THROTTLE_MS = 1000;

const ACTIVITY_EVENTS: ReadonlyArray<keyof WindowEventMap> = [
  'pointerdown',
  'keydown',
  'scroll',
  'touchstart',
  'mousemove',
];

function readLastActiveAt(): number | null {
  try {
    const raw = window.localStorage.getItem(IDLE_LAST_ACTIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastActiveAt(timestamp: number | null): void {
  try {
    if (timestamp === null) window.localStorage.removeItem(IDLE_LAST_ACTIVE_STORAGE_KEY);
    else window.localStorage.setItem(IDLE_LAST_ACTIVE_STORAGE_KEY, String(timestamp));
  } catch {
    // Storage can be unavailable (private mode); fall back to in-memory tracking only.
  }
}

export interface IdleSessionGuardProps {
  /** Total inactivity duration before automatic sign-out (default: 5 minutes). */
  idleTimeoutMs?: number;
  /** Duration before timeout when the warning dialog appears (default: 60 seconds). */
  warningWindowMs?: number;
  /** Minimum interval between activity timestamp writes (default: 1 second). */
  activityThrottleMs?: number;
}

/**
 * Monitors user inactivity while signed in, warns before the session expires, and
 * signs out automatically if the user does not extend the session in time.
 *
 * Uses wall-clock timestamps persisted in `localStorage` so background tab throttling,
 * device sleep, and multi-tab activity stay accurate and synchronized.
 */
export function IdleSessionGuard({
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  warningWindowMs = DEFAULT_WARNING_WINDOW_MS,
  activityThrottleMs = DEFAULT_ACTIVITY_THROTTLE_MS,
}: IdleSessionGuardProps) {
  const { status, signOut } = useAuth();
  const navigate = useNavigate();

  const titleId = useId();
  const descriptionId = useId();
  const extendButtonRef = useRef<HTMLButtonElement>(null);

  const [warningSecondsLeft, setWarningSecondsLeft] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const lastActiveAtRef = useRef<number>(Date.now());
  const lastRecordedEventAtRef = useRef<number>(0);
  const warningOpenRef = useRef<boolean>(false);
  const logoutInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    warningOpenRef.current = warningSecondsLeft !== null;
  }, [warningSecondsLeft]);

  const performSignOut = useCallback(
    async (reason: 'idle' | 'manual') => {
      if (logoutInFlightRef.current) return;
      logoutInFlightRef.current = true;
      setSigningOut(true);
      setWarningSecondsLeft(null);
      writeLastActiveAt(null);

      try {
        await signOut();
      } finally {
        logoutInFlightRef.current = false;
        setSigningOut(false);
        navigate(reason === 'idle' ? '/signin?reason=idle' : '/signin', { replace: true });
      }
    },
    [signOut, navigate],
  );

  const evaluateIdleState = useCallback(() => {
    if (status !== 'signed-in' || logoutInFlightRef.current) return;

    const now = Date.now();
    const remainingMs = idleTimeoutMs - (now - lastActiveAtRef.current);

    if (remainingMs <= 0) {
      void performSignOut('idle');
      return;
    }

    if (remainingMs <= warningWindowMs) {
      setWarningSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
    } else {
      setWarningSecondsLeft(null);
    }
  }, [status, idleTimeoutMs, warningWindowMs, performSignOut]);

  const handleExtendSession = useCallback(() => {
    if (signingOut) return;
    const now = Date.now();
    lastActiveAtRef.current = now;
    lastRecordedEventAtRef.current = now;
    writeLastActiveAt(now);
    setWarningSecondsLeft(null);
  }, [signingOut]);

  const handleSignOutNow = useCallback(() => {
    void performSignOut('manual');
  }, [performSignOut]);

  // Clear the persisted timestamp whenever the user is signed out so the next fresh
  // sign-in never inherits a stale idle timestamp from an earlier session.
  useEffect(() => {
    if (status === 'signed-out') {
      writeLastActiveAt(null);
      setWarningSecondsLeft(null);
    }
  }, [status]);

  // Focus the primary extend action when the warning modal first opens.
  useEffect(() => {
    if (warningSecondsLeft !== null) {
      extendButtonRef.current?.focus();
    }
  }, [warningSecondsLeft !== null]);

  useEffect(() => {
    if (status !== 'signed-in') return undefined;

    const now = Date.now();
    const stored = readLastActiveAt();
    if (stored !== null && stored <= now) {
      lastActiveAtRef.current = stored;
    } else {
      lastActiveAtRef.current = now;
      writeLastActiveAt(now);
    }

    evaluateIdleState();

    function handleActivity(): void {
      // Once the warning modal is visible, require an explicit click on "Perpanjang sesi"
      // so an accidental mouse bump cannot silently dismiss the prompt.
      if (warningOpenRef.current || logoutInFlightRef.current) return;

      const timestamp = Date.now();
      if (timestamp - lastRecordedEventAtRef.current < activityThrottleMs) return;

      lastRecordedEventAtRef.current = timestamp;
      lastActiveAtRef.current = timestamp;
      writeLastActiveAt(timestamp);
    }

    function handleStorage(event: StorageEvent): void {
      if (event.key !== IDLE_LAST_ACTIVE_STORAGE_KEY) return;
      if (event.newValue === null) return;

      const parsed = Number(event.newValue);
      if (Number.isFinite(parsed) && parsed > lastActiveAtRef.current) {
        lastActiveAtRef.current = parsed;
        evaluateIdleState();
      }
    }

    function handleVisibilityOrFocus(): void {
      if (document.visibilityState === 'hidden') return;
      evaluateIdleState();
    }

    const intervalId = window.setInterval(evaluateIdleState, 1000);

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity);
      }
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [status, activityThrottleMs, evaluateIdleState]);

  if (status !== 'signed-in' || warningSecondsLeft === null) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 shadow-lg"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          Sesi akan segera berakhir
        </h2>

        <p id={descriptionId} className="mt-2 text-sm text-[var(--color-content-muted)]">
          Tidak ada aktivitas yang terdeteksi. Demi keamanan akun, Anda akan keluar otomatis dalam{' '}
          <span className="font-semibold text-[var(--color-warning-ink)] tabular-nums">
            {warningSecondsLeft} detik
          </span>
          .
        </p>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
            disabled={signingOut}
            onClick={handleSignOutNow}
          >
            {signingOut ? 'Keluar…' : 'Keluar sekarang'}
          </button>
          <button
            ref={extendButtonRef}
            type="button"
            className="rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-sm font-medium text-[var(--color-brand-contrast)] disabled:opacity-60"
            disabled={signingOut}
            onClick={handleExtendSession}
          >
            Perpanjang sesi
          </button>
        </div>
      </div>
    </div>
  );
}
