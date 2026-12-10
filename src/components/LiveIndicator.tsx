import React from 'react';

export type ConnectionState = 'live' | 'reconnecting' | 'offline';

export interface LiveIndicatorProps {
  state: ConnectionState;
  lastUpdatedTime?: string;
  onClick?: () => void;
}

export function LiveIndicator({ state, lastUpdatedTime = '13:25', onClick }: LiveIndicatorProps) {
  const cls =
    state === 'live'
      ? 'live-pill is-live'
      : state === 'reconnecting'
        ? 'live-pill is-reconnecting'
        : 'live-pill is-offline';

  const label =
    state === 'live'
      ? 'Live · Auto-sync <5s'
      : state === 'reconnecting'
        ? `Reconnecting… Last updated ${lastUpdatedTime}`
        : 'Offline · Sync paused';

  return (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      aria-label={`Connection status: ${label}. Click to cycle connection state`}
    >
      <span className="live-dot" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
