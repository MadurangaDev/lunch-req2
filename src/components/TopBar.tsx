import React from 'react';
import { User } from '../domain/types.ts';
import { CalendarIcon, LockIcon, ShieldIcon, UserIcon, UtensilsIcon } from './Icons.tsx';

export interface TopBarProps {
  branchName: string;
  serviceDate: string;
  currentUser: User | null;
  onSwitchUser: () => void;
  rightSlot?: React.ReactNode;
}

export function TopBar({
  branchName,
  serviceDate,
  currentUser,
  onSwitchUser,
  rightSlot,
}: TopBarProps) {
  return (
    <header className="topbar no-print">
      <div className="topbar-inner">
        <div className="topbar-left">
          <div className="brand-mark" aria-hidden="true">
            <UtensilsIcon />
          </div>
          <div className="brand-text">
            <span className="brand-title">Lunch Request Manager</span>
            <span className="brand-sub">{branchName}</span>
          </div>

          <span className="topbar-divider" aria-hidden="true" />

          <div className="date-pill">
            <CalendarIcon />
            <span className="t-mono tabular-nums">{serviceDate}</span>
            <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
              Asia/Colombo
            </span>
          </div>
        </div>

        <div className="topbar-right">
          {rightSlot}
          <div className="session-pill">
            <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
              {currentUser ? 'Signed in:' : 'Session:'}
            </span>
            <strong className="t-label">
              {currentUser ? currentUser.name : 'Not signed in'}
            </strong>
            {currentUser ? (
              <span className="badge badge-role" role="status">
                {currentUser.role === 'Advisor' ? <UserIcon size={13} /> : <ShieldIcon />}
                <span>{currentUser.role}</span>
              </span>
            ) : (
              <span className="badge badge-locked" role="status">
                <LockIcon size={13} />
                <span>Locked</span>
              </span>
            )}
          </div>

          <button type="button" className="btn btn-secondary" onClick={onSwitchUser}>
            Switch user
          </button>
        </div>
      </div>
    </header>
  );
}
