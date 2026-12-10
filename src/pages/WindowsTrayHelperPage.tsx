import React, { useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import { ChevronLeftIcon, UtensilsIcon } from '../components/Icons.tsx';
import { User } from '../domain/types.ts';

export interface WindowsTrayHelperPageProps {
  api: LunchApi;
  currentUser: User | null;
  onBackToSignIn: () => void;
  onOpenCrDashboard: () => void;
}

export function WindowsTrayHelperPage({
  api,
  currentUser,
  onBackToSignIn,
  onOpenCrDashboard,
}: WindowsTrayHelperPageProps) {
  const [trayPin, setTrayPin] = useState<string>('');
  const [connected, setConnected] = useState<boolean>(currentUser?.role === 'CR Officer');
  const [muted, setMuted] = useState<boolean>(false);
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFeedback(null);
    const users = await api.listUsers();
    const crUser = users.find((u) => u.role === 'CR Officer' && u.active);
    if (!crUser) {
      setPinFeedback({ ok: false, text: 'No active CR Officer user configured.' });
      return;
    }
    const res = await api.login({ userId: crUser.id, pin: trayPin });
    if (res.ok) {
      setConnected(true);
      setPinFeedback({ ok: true, text: `Connected as ${crUser.name}. Live alerts enabled.` });
    } else {
      setPinFeedback({ ok: false, text: res.errorMessage ?? 'Invalid PIN.' });
    }
  };

  const handleToastActivate = () => {
    onOpenCrDashboard();
  };

  return (
    <div className="app-shell">
      <main className="main-container" style={{ maxWidth: 1180 }}>
        {/* Sheet Header */}
        <header
          className="flex-between"
          style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}
        >
          <div className="flex-col" style={{ gap: 2 }}>
            <span className="t-label" style={{ color: 'var(--primary)' }}>
              Companion Desktop Utility · CR Officer PCs
            </span>
            <h1 className="t-h1">Windows Tray Helper Mockups</h1>
          </div>
          <div className="flex-row">
            <span className="t-body" style={{ color: 'var(--text-muted)' }}>
              Clicking any toast opens CR Officer Dashboard in Edge / Chrome
            </span>
            <button type="button" className="btn btn-secondary" onClick={onBackToSignIn}>
              <ChevronLeftIcon />
              <span>Back to Sign In</span>
            </button>
          </div>
        </header>

        {/* 2x2 Grid of Companion Mockups */}
        <div className="grid-12" style={{ alignItems: 'start' }}>
          {/* 1. First-Run PIN Window */}
          <section className="panel-subtle col-5 flex-col" style={{ gap: 10 }}>
            <span className="t-label" style={{ color: 'var(--text-muted)' }}>
              1. First-run setup window
            </span>

            <div
              className="panel"
              style={{
                padding: 0,
                overflow: 'hidden',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div
                className="flex-between"
                style={{
                  background: 'var(--surface-subtle)',
                  padding: '8px 14px',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div className="flex-row" style={{ gap: 8 }}>
                  <span
                    className="t-mono t-label"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      background: 'var(--primary)',
                      color: 'var(--on-primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-hidden="true"
                  >
                    L
                  </span>
                  <span className="t-label">Lunch Request Tray Helper — Sign In</span>
                </div>
                <span className="t-mono" style={{ color: 'var(--text-muted)' }} aria-hidden="true">
                  ×
                </span>
              </div>

              <form
                className="flex-col"
                style={{ padding: 16, gap: 12 }}
                onSubmit={(e) => void handleConnect(e)}
              >
                <div className="flex-col" style={{ gap: 4 }}>
                  <h2 className="t-h2">Connect CR Officer alerts</h2>
                  <p className="t-body" style={{ margin: 0, color: 'var(--text-muted)' }}>
                    Enter your 4-digit PIN to receive live lunch request alerts on this PC.
                  </p>
                </div>

                <div className="panel-subtle flex-between" style={{ padding: '8px 12px' }}>
                  <span className="t-label">Nimali Fernando</span>
                  <span className="badge badge-role">CR Officer</span>
                </div>

                <div className="field-group">
                  <label htmlFor="tray-pin-input" className="field-label">
                    4-digit PIN
                  </label>
                  <input
                    id="tray-pin-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={trayPin}
                    onChange={(e) => setTrayPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="input t-plate-hero"
                    style={{ textAlign: 'center', letterSpacing: '0.3em' }}
                  />
                </div>

                {pinFeedback && (
                  <div
                    role="status"
                    className={`alert ${pinFeedback.ok ? 'alert-success' : 'alert-error'}`}
                  >
                    <span>{pinFeedback.text}</span>
                  </div>
                )}

                <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setTrayPin('');
                      setPinFeedback(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Connect
                  </button>
                </div>
              </form>
            </div>
          </section>

          {/* 2. System Tray Icon States + Right-Click Menu */}
          <section className="panel-subtle col-7 flex-col" style={{ gap: 10 }}>
            <span className="t-label" style={{ color: 'var(--text-muted)' }}>
              2. System tray icon states &amp; right-click menu
            </span>

            <div className="grid-2" style={{ alignItems: 'end', gap: 12 }}>
              <div className="flex-col" style={{ gap: 10 }}>
                <div className="panel flex-row" style={{ padding: 12, gap: 12 }}>
                  <div
                    style={{
                      position: 'relative',
                      width: 38,
                      height: 38,
                      borderRadius: 'var(--radius-control)',
                      background: 'var(--primary)',
                      color: 'var(--on-primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-hidden="true"
                  >
                    <UtensilsIcon />
                    <span
                      style={{
                        position: 'absolute',
                        bottom: -3,
                        right: -3,
                        width: 12,
                        height: 12,
                        borderRadius: 9999,
                        background: 'var(--status-proceeded-border)',
                        border: '2px solid var(--surface)',
                      }}
                    />
                  </div>
                  <div className="flex-col" style={{ gap: 2 }}>
                    <span className="t-label">Connected</span>
                    <span className="t-body" style={{ color: 'var(--status-proceeded)' }}>
                      Live sync active
                    </span>
                  </div>
                </div>

                <div className="panel flex-row" style={{ padding: 12, gap: 12 }}>
                  <div
                    style={{
                      position: 'relative',
                      width: 38,
                      height: 38,
                      borderRadius: 'var(--radius-control)',
                      background: 'var(--surface-muted)',
                      color: 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    aria-hidden="true"
                  >
                    <UtensilsIcon />
                    <span
                      style={{
                        position: 'absolute',
                        bottom: -3,
                        right: -3,
                        width: 12,
                        height: 12,
                        borderRadius: 9999,
                        background: 'var(--error-border)',
                        border: '2px solid var(--surface)',
                      }}
                    />
                  </div>
                  <div className="flex-col" style={{ gap: 2 }}>
                    <span className="t-label">Disconnected</span>
                    <span className="t-body" style={{ color: 'var(--error)' }}>
                      Reconnecting to branch server…
                    </span>
                  </div>
                </div>
              </div>

              {/* Right-Click Context Menu */}
              <div
                className="panel flex-col"
                style={{ padding: '6px 0', gap: 2, borderColor: 'var(--border-strong)' }}
              >
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    border: 0,
                    borderRadius: 0,
                    justifyContent: 'flex-start',
                    color: 'var(--primary)',
                  }}
                  onClick={onOpenCrDashboard}
                >
                  Open CR Dashboard
                </button>
                <div
                  className="t-meta"
                  style={{
                    padding: '6px 16px',
                    color: 'var(--text-muted)',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  Status: {connected ? 'Connected' : 'Disconnected'} · Nimali Fernando
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ border: 0, borderRadius: 0, justifyContent: 'flex-start' }}
                  onClick={() => setMuted((prev) => !prev)}
                >
                  {muted ? 'Unmute sound alerts' : 'Mute sound alerts'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    border: 0,
                    borderRadius: 0,
                    justifyContent: 'flex-start',
                    borderBottom: '1px solid var(--border)',
                  }}
                  onClick={onBackToSignIn}
                >
                  Switch CR Officer (PIN)
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ border: 0, borderRadius: 0, justifyContent: 'flex-start' }}
                  onClick={onBackToSignIn}
                >
                  Exit Tray Helper
                </button>
              </div>
            </div>
          </section>

          {/* 3. Windows-Style Toast Notifications */}
          <section className="panel-subtle col-7 flex-col" style={{ gap: 10 }}>
            <span className="t-label" style={{ color: 'var(--text-muted)' }}>
              3. Windows toast notifications (click opens CR Dashboard)
            </span>

            <div className="grid-2" style={{ gap: 12 }}>
              <button
                type="button"
                className="win-toast"
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={handleToastActivate}
              >
                <div className="flex-between" style={{ width: '100%' }}>
                  <span className="t-label" style={{ color: '#9DD0D3' }}>
                    Lunch Request Manager
                  </span>
                  <span className="badge badge-addendum">Addendum</span>
                </div>
                <span className="t-body" style={{ fontWeight: 600 }}>
                  New lunch request – <span className="t-mono">CAB-1234</span>, Chicken (Addendum)
                </span>
                <span className="t-meta" style={{ color: '#C5CED0' }}>
                  Click to open CR Dashboard
                </span>
              </button>

              <button
                type="button"
                className="win-toast"
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={handleToastActivate}
              >
                <div className="flex-between" style={{ width: '100%' }}>
                  <span className="t-label" style={{ color: '#9DD0D3' }}>
                    Lunch Request Manager
                  </span>
                  <span className="badge badge-pending">Pending</span>
                </div>
                <span className="t-h3" style={{ color: '#FFFFFF' }}>
                  3 new requests
                </span>
                <span className="t-meta" style={{ color: '#C5CED0' }}>
                  2 Chicken · 1 Fish · Click to open CR Dashboard
                </span>
              </button>
            </div>
          </section>

          {/* 4. Reconnection Toast */}
          <section className="panel-subtle col-5 flex-col" style={{ gap: 10 }}>
            <span className="t-label" style={{ color: 'var(--text-muted)' }}>
              4. Reconnection toast
            </span>

            <button
              type="button"
              className="win-toast"
              style={{
                borderColor: 'var(--status-proceeded-border)',
                textAlign: 'left',
                cursor: 'pointer',
              }}
              onClick={handleToastActivate}
            >
              <div className="flex-between" style={{ width: '100%' }}>
                <span className="t-label" style={{ color: '#9DD0D3' }}>
                  Lunch Request Manager
                </span>
                <span className="badge badge-proceeded">Online</span>
              </div>
              <span className="t-body" style={{ fontWeight: 600 }}>
                Reconnected – 2 requests arrived while offline.
              </span>
              <span className="t-meta" style={{ color: '#C5CED0' }}>
                Click to open CR Dashboard
              </span>
            </button>
          </section>
        </div>
      </main>
    </div>
  );
}
