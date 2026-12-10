import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import {
  AlertCircleIcon,
  CheckCircleIcon,
  LockIcon,
  LogInIcon,
  ShieldIcon,
  UserIcon,
  WarningTriangleIcon,
} from '../components/Icons.tsx';
import { PinPad } from '../components/PinPad.tsx';
import { PinLockStatus, Role, User } from '../domain/types.ts';

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  Advisor: 'Service Advisor — Log & edit customer lunch requests',
  'CR Officer': 'CR Officer — Live counts & batch processing',
  Finance: 'Finance — Read-only printable daily records',
  Admin: 'Admin — Branch users, PINs & meal settings',
};

function formatCountdown(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export interface SignInPageProps {
  api: LunchApi;
  onSignedIn: (user: User) => void;
  onNavigateRoute: (hashRoute: string) => void;
}

export function SignInPage({ api, onSignedIn, onNavigateRoute }: SignInPageProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [rememberedName, setRememberedName] = useState<string>('');
  const [enteredPin, setEnteredPin] = useState<string>('');
  const [lockStatus, setLockStatus] = useState<PinLockStatus | null>(null);
  const [lockSecondsRemaining, setLockSecondsRemaining] = useState<number>(0);
  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const selectRef = useRef<HTMLSelectElement>(null);

  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null;

  const refreshUsers = useCallback(async () => {
    const all = await api.listUsers();
    const activeUsers = all.filter((u) => u.active);
    setUsers(activeUsers);
    if (activeUsers.length === 0) return;

    const lastId = api.getLastSelectedUserId();
    const initial = activeUsers.find((u) => u.id === lastId) ?? activeUsers[0];
    setSelectedUserId((prev) => (prev && activeUsers.some((u) => u.id === prev) ? prev : initial.id));
    setRememberedName(initial.name);
  }, [api]);

  useEffect(() => {
    void refreshUsers();
    return api.subscribe((evt) => {
      if (evt.type === 'USERS_UPDATED') {
        void refreshUsers();
      }
    });
  }, [api, refreshUsers]);

  const syncLockStatus = useCallback(
    async (userId: string) => {
      if (!userId) return;
      const status = await api.getPinLockStatus(userId);
      setLockStatus(status);
      if (status.lockedUntilMs !== null) {
        const diff = Math.max(0, Math.ceil((status.lockedUntilMs - api.getNow().getTime()) / 1000));
        setLockSecondsRemaining(diff);
      } else {
        setLockSecondsRemaining(0);
      }
    },
    [api],
  );

  useEffect(() => {
    if (!selectedUserId) return;
    setEnteredPin('');
    setWrongMessage(null);
    setSuccessMessage(null);
    void syncLockStatus(selectedUserId);
  }, [selectedUserId, syncLockStatus]);

  const isLocked =
    lockStatus?.lockedUntilMs !== null &&
    lockStatus?.lockedUntilMs !== undefined &&
    lockSecondsRemaining > 0;

  useEffect(() => {
    if (!lockStatus?.lockedUntilMs) {
      setLockSecondsRemaining(0);
      return;
    }
    const update = () => {
      const rem = Math.max(
        0,
        Math.ceil(((lockStatus.lockedUntilMs ?? 0) - api.getNow().getTime()) / 1000),
      );
      setLockSecondsRemaining(rem);
      if (rem === 0) {
        void syncLockStatus(lockStatus.userId);
      }
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [lockStatus, api, syncLockStatus]);

  const submitPin = useCallback(
    async (pinValue: string) => {
      if (!selectedUser || pinValue.length < 4 || submitting) return;
      setSubmitting(true);
      const res = await api.login({ userId: selectedUser.id, pin: pinValue });
      setLockStatus(res.lockStatus);
      setSubmitting(false);

      if (res.ok && res.user) {
        setWrongMessage(null);
        setSuccessMessage(`Signed in as ${res.user.name} (${res.user.role}).`);
        window.setTimeout(() => {
          onSignedIn(res.user!);
        }, 160);
      } else {
        if (res.lockStatus.lockedUntilMs !== null) {
          setWrongMessage(null);
          const rem = Math.max(
            0,
            Math.ceil((res.lockStatus.lockedUntilMs - api.getNow().getTime()) / 1000),
          );
          setLockSecondsRemaining(rem);
        } else {
          setWrongMessage(res.errorMessage ?? 'Incorrect PIN.');
        }
        window.setTimeout(() => setEnteredPin(''), 260);
      }
    },
    [api, onSignedIn, selectedUser, submitting],
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (!selectedUser?.pinRequired || submitting) return;
      if (enteredPin.length >= 4) return;
      const next = enteredPin + digit;
      setEnteredPin(next);
      if (next.length === 4) {
        void submitPin(next);
      }
    },
    [enteredPin, selectedUser, submitPin, submitting],
  );

  const handleBackspace = useCallback(() => {
    setEnteredPin((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setEnteredPin('');
    if (!isLocked) setWrongMessage(null);
  }, [isLocked]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (document.activeElement === selectRef.current) return;
      if (!selectedUser?.pinRequired) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleClear, handleDigit, selectedUser]);

  async function handleAdvisorLogin() {
    if (!selectedUser || submitting) return;
    setSubmitting(true);
    const res = await api.login({ userId: selectedUser.id });
    setSubmitting(false);
    if (res.ok && res.user) {
      onSignedIn(res.user);
    }
  }

  async function handlePreviewState(mode: 'default' | 'wrong' | 'locked') {
    if (!selectedUser) return;
    if (mode === 'default') {
      const clean = await api.resetPinLockForDemo(selectedUser.id);
      setLockStatus(clean);
      setLockSecondsRemaining(0);
      setEnteredPin('');
      setWrongMessage(null);
      setSuccessMessage(null);
    } else if (mode === 'wrong') {
      const clean = await api.resetPinLockForDemo(selectedUser.id);
      setLockStatus(clean);
      setLockSecondsRemaining(0);
      setEnteredPin('9999');
      setSuccessMessage(null);
      setWrongMessage('Incorrect PIN. 4 attempts remaining.');
    } else {
      const locked = await api.triggerPinLockForDemo(selectedUser.id);
      setLockStatus(locked);
      setEnteredPin('');
      setWrongMessage(null);
      setSuccessMessage(null);
    }
  }

  return (
    <main className="main-container" style={{ justifyContent: 'center' }}>
      <div className="grid-12" style={{ maxWidth: 960, width: '100%', margin: '0 auto' }}>
        {/* Left Column: Identity Selection */}
        <section
          className="panel col-6 flex-col"
          style={{ justifyContent: 'space-between', gap: 16 }}
        >
          <div className="flex-col" style={{ gap: 14 }}>
            <div className="flex-col" style={{ gap: 4 }}>
              <h1 className="t-h1">Sign in to your shift</h1>
              <p className="t-body" style={{ color: 'var(--text-muted)', margin: 0 }}>
                Shared branch workstation. Confirm your name below before logging or processing
                lunch requests.
              </p>
            </div>

            {/* Not you? Shared-PC Pre-selection Notice */}
            <div className="panel-subtle flex-between" style={{ padding: '10px 12px' }}>
              <div className="flex-row">
                <UserIcon size={16} color="var(--primary)" />
                <span className="t-body">
                  Last user: <strong>{rememberedName || selectedUser?.name || '—'}</strong>
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 40, padding: '6px 12px' }}
                onClick={() => selectRef.current?.focus()}
              >
                Not you?
              </button>
            </div>

            {/* Branch User Dropdown */}
            <div className="field-group">
              <label htmlFor="user-select" className="field-label">
                Active branch user
              </label>
              <select
                ref={selectRef}
                id="user-select"
                className="select"
                value={selectedUserId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedUserId(id);
                  api.setLastSelectedUserId(id);
                }}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} — {u.role === 'Advisor' ? 'Service Advisor (No PIN)' : `${u.role} (PIN required)`}
                  </option>
                ))}
              </select>
            </div>

            {/* Selected Role Summary */}
            {selectedUser ? (
              <div className="panel-subtle flex-between" style={{ padding: 12 }}>
                <div className="flex-col" style={{ gap: 2 }}>
                  <span className="t-meta">Selected role &amp; access</span>
                  <span className="t-body" style={{ fontWeight: 600 }}>
                    {ROLE_DESCRIPTIONS[selectedUser.role]}
                  </span>
                </div>
                <span className="badge badge-role" role="status">
                  <ShieldIcon />
                  <span>{selectedUser.role}</span>
                </span>
              </div>
            ) : null}
          </div>

          {/* Advisor Direct Sign-In Action OR Demo State Preview */}
          <div
            className="flex-col"
            style={{ gap: 10, borderTop: '1px solid var(--border)', paddingTop: 12 }}
          >
            {selectedUser && !selectedUser.pinRequired ? (
              <div className="flex-col" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-loading"
                  style={{ width: '100%', minHeight: 44 }}
                  disabled={submitting}
                  onClick={() => void handleAdvisorLogin()}
                >
                  <LogInIcon />
                  <span>{submitting ? 'Signing in…' : `Sign in as ${selectedUser.name}`}</span>
                </button>
                <span className="t-meta" style={{ textAlign: 'center' }}>
                  Service Advisors enter directly with no PIN required.
                </span>
              </div>
            ) : (
              <div className="flex-between">
                <span className="t-meta">Preview PIN state:</span>
                <div className="flex-row" role="group" aria-label="Preview PIN states">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 40, padding: '6px 10px' }}
                    onClick={() => void handlePreviewState('default')}
                  >
                    Default
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 40, padding: '6px 10px' }}
                    onClick={() => void handlePreviewState('wrong')}
                  >
                    Wrong PIN
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 40, padding: '6px 10px' }}
                    onClick={() => void handlePreviewState('locked')}
                  >
                    Locked (15:00)
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: 4-Digit PIN Keypad */}
        <section
          className="panel col-6 flex-col"
          style={{
            justifyContent: 'space-between',
            gap: 14,
            opacity: selectedUser?.pinRequired ? 1 : 0.45,
            pointerEvents: selectedUser?.pinRequired ? 'auto' : 'none',
          }}
        >
          <div className="flex-col" style={{ gap: 12 }}>
            <div className="flex-between">
              <h2 className="t-h2">Enter 4-digit PIN</h2>
              <span className="badge badge-locked">
                <LockIcon size={13} />
                <span>{selectedUser?.pinRequired ? '4-digit PIN' : 'No PIN needed'}</span>
              </span>
            </div>

            <PinPad
              value={enteredPin}
              disabled={!selectedUser?.pinRequired || submitting}
              isError={isLocked}
              onDigit={handleDigit}
              onBackspace={handleBackspace}
              onClear={handleClear}
            />

            {/* Live Feedback Regions */}
            {wrongMessage && !isLocked ? (
              <div className="alert alert-warning" role="alert" aria-live="assertive">
                <div className="alert-body">
                  <WarningTriangleIcon />
                  <span>{wrongMessage}</span>
                </div>
              </div>
            ) : null}

            {isLocked ? (
              <div className="alert alert-error" role="alert" aria-live="assertive">
                <div className="alert-body">
                  <AlertCircleIcon />
                  <span>
                    Too many wrong PINs. Try again in{' '}
                    <strong className="t-mono tabular-nums">
                      {formatCountdown(lockSecondsRemaining)}
                    </strong>
                  </span>
                </div>
              </div>
            ) : null}

            {successMessage ? (
              <div className="alert alert-success" role="status" aria-live="polite">
                <div className="alert-body">
                  <CheckCircleIcon />
                  <span>{successMessage}</span>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* Subtle companion route links */}
      <div
        className="flex-between"
        style={{ maxWidth: 960, width: '100%', margin: '0 auto', paddingTop: 4 }}
      >
        <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
          Local LAN branch workstation · Plain HTTP offline mode
        </span>
        <div className="flex-row" style={{ gap: 12 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 40, padding: '6px 12px' }}
            onClick={() => onNavigateRoute('#/tray')}
          >
            Windows Tray Helper
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 40, padding: '6px 12px' }}
            onClick={() => onNavigateRoute('#/print')}
          >
            A4 Print Layout
          </button>
        </div>
      </div>
    </main>
  );
}
