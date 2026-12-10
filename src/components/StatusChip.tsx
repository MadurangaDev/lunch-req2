import React from 'react';
import { RequestStatus } from '../domain/types.ts';

export function StatusChip({ status }: { status: RequestStatus }) {
  if (status === 'Pending') {
    return (
      <span className="badge badge-pending">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span>Pending</span>
      </span>
    );
  }
  if (status === 'Proceeded') {
    return (
      <span className="badge badge-proceeded">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <span>Proceeded</span>
      </span>
    );
  }
  return (
    <span className="badge badge-cancelled">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
      <span>Cancelled</span>
    </span>
  );
}

export function AddendumChip({ label = 'Addendum' }: { label?: string }) {
  return (
    <span className="badge badge-addendum">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span>{label}</span>
    </span>
  );
}
