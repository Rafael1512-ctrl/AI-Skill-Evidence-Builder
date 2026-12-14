import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthStatus, AuthValue } from '../lib/auth.js';
import {
  DEFAULT_IDLE_TIMEOUT_MS,
  DEFAULT_WARNING_WINDOW_MS,
  IDLE_LAST_ACTIVE_STORAGE_KEY,
  IdleSessionGuard,
  type IdleSessionGuardProps,
} from './IdleSessionGuard.js';

const mockUseAuth = vi.fn<() => AuthValue>();

vi.mock('../lib/auth.js', () => ({
  useAuth: () => mockUseAuth(),
}));

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function makeAuth(overrides: Partial<AuthValue> = {}): AuthValue {
  return {
    status: 'signed-in' as AuthStatus,
    mode: 'dev',
    token: 'test-token',
    profile: null,
    googleLink: null,
    authError: null,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signInWithGoogle: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    reload: vi.fn(),
    ...overrides,
  };
}

function renderGuard(props: IdleSessionGuardProps = {}, initialEntry = '/dashboard/job-seeker') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <IdleSessionGuard {...props} />
      <Routes>
        <Route path="*" element={<LocationEcho />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('IdleSessionGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'));
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('does nothing when the user is signed out', () => {
    const auth = makeAuth({ status: 'signed-out', token: null });
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS + 10_000);
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('shows the warning dialog at 4 minutes and signs out automatically at 5 minutes', async () => {
    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    // Still active before the 4-minute mark
    act(() => {
      vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS - DEFAULT_WARNING_WINDOW_MS - 1000);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // Reaches 4 minutes (60 seconds remaining)
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText(/sesi akan segera berakhir/i)).toBeInTheDocument();
    expect(screen.getByText(/60 detik/i)).toBeInTheDocument();

    // Passive mouse movement while modal is open must not dismiss the modal
    act(() => {
      fireEvent.mouseMove(window);
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText(/50 detik/i)).toBeInTheDocument();

    // Remaining 50 seconds expire -> auto sign-out and redirect to /signin?reason=idle
    await act(async () => {
      vi.advanceTimersByTime(50_000);
      await Promise.resolve();
    });

    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent('/signin?reason=idle');
  });

  it('extends the session and resets the timer when clicking Perpanjang sesi', () => {
    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    // Advance to warning window (4 minutes)
    act(() => {
      vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS - DEFAULT_WARNING_WINDOW_MS);
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    // Click extend
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /perpanjang sesi/i }));
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // Another 3 minutes should NOT trigger the dialog or sign out
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 1000);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('resets the idle timer on user activity before the warning window', () => {
    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    // Advance 3 minutes, then simulate a keydown
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 1000);
      fireEvent.keyDown(window, { key: 'a' });
    });

    // Advance another 3 minutes (6 minutes total, but only 3 minutes since keydown)
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 1000);
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('signs out immediately to /signin when clicking Keluar sekarang', async () => {
    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS - DEFAULT_WARNING_WINDOW_MS);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /keluar sekarang/i }));
      await Promise.resolve();
    });

    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent('/signin');
    expect(screen.getByTestId('location')).not.toHaveTextContent('reason=idle');
  });

  it('signs out immediately on load if persisted last-active timestamp is older than 5 minutes', async () => {
    const staleTimestamp = Date.now() - DEFAULT_IDLE_TIMEOUT_MS - 5000;
    window.localStorage.setItem(IDLE_LAST_ACTIVE_STORAGE_KEY, String(staleTimestamp));

    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    await act(async () => {
      renderGuard();
      await Promise.resolve();
    });

    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent('/signin?reason=idle');
  });

  it('dismisses the warning dialog when another tab records newer activity via storage event', () => {
    const auth = makeAuth();
    mockUseAuth.mockReturnValue(auth);

    renderGuard();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_IDLE_TIMEOUT_MS - DEFAULT_WARNING_WINDOW_MS);
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: IDLE_LAST_ACTIVE_STORAGE_KEY,
          newValue: String(Date.now()),
        }),
      );
    });

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
