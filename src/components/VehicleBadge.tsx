import React from 'react';

export interface VehicleBadgeProps {
  vehicle: string;
  repeatCount?: number;
  cancelled?: boolean;
  printStyle?: boolean;
}

export function VehicleBadge({
  vehicle,
  repeatCount = 1,
  cancelled = false,
  printStyle = false,
}: VehicleBadgeProps) {
  return (
    <span style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span
        className="t-plate-table"
        style={
          cancelled
            ? { textDecoration: 'line-through', color: 'var(--status-cancelled)' }
            : undefined
        }
      >
        {vehicle}
      </span>
      {repeatCount > 1 && !cancelled ? (
        <span
          className="badge badge-repeat"
          style={printStyle ? { borderColor: '#000', color: '#000', background: '#fff' } : undefined}
          title={`${repeatCount} active meals for ${vehicle} today`}
        >
          ×{repeatCount}
        </span>
      ) : null}
    </span>
  );
}
