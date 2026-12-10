import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import { InputDatePicker } from '../components/DatePicker.tsx';
import {
  DownloadIcon,
  LockIcon,
  PrinterIcon,
  WarningTriangleIcon,
} from '../components/Icons.tsx';
import { MealChip } from '../components/MealChip.tsx';
import { AddendumChip } from '../components/StatusChip.tsx';
import { VehicleBadge } from '../components/VehicleBadge.tsx';
import { formatColomboDateTime, isBeforeCutoffTime } from '../domain/clock.ts';
import { computeMealCounts, getRepeatCountsByVehicle } from '../domain/rules.ts';
import { DailySnapshot } from '../domain/types.ts';

function csvEscape(val: string | number): string {
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface FinanceViewPageProps {
  api: LunchApi;
  today: string;
  onNavigatePrint: (date: string) => void;
}

export function FinanceViewPage({ api, today, onNavigatePrint }: FinanceViewPageProps) {
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [snapshot, setSnapshot] = useState<DailySnapshot | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    const snap = await api.getDailySnapshot(selectedDate);
    setSnapshot(snap);
  }, [api, selectedDate]);

  useEffect(() => {
    void loadSnapshot();
    return api.subscribe((evt) => {
      if (evt.serviceDate === selectedDate) {
        void loadSnapshot();
      }
    });
  }, [api, loadSnapshot, selectedDate]);

  const revisions = snapshot?.revisions ?? [];
  const adjustments = snapshot?.adjustments ?? [];
  const requests = snapshot?.requests ?? [];

  const proceededCurrentRequests = useMemo(
    () => requests.filter((r) => r.status === 'Proceeded'),
    [requests],
  );
  const dayNetTotals = useMemo(
    () => computeMealCounts(proceededCurrentRequests),
    [proceededCurrentRequests],
  );
  const repeatCounts = useMemo(
    () => getRepeatCountsByVehicle(requests, selectedDate),
    [requests, selectedDate],
  );

  const cutoffTime = snapshot?.branch.financeReportTime ?? '15:30';
  const showCutoffWarning =
    selectedDate === today && isBeforeCutoffTime(api.getNow(), cutoffTime);

  function handleExportCsv() {
    if (!snapshot) return;
    const lines: string[] = [];
    lines.push(
      ['Section', 'Revision', 'Vehicle', 'Advisor', 'Meal', 'Created', 'Proceeded', 'Notes']
        .map(csvEscape)
        .join(','),
    );
    for (const rev of snapshot.revisions) {
      for (const item of rev.items) {
        lines.push(
          [
            'Proceeded Batch',
            rev.addendum ? `Revision ${rev.revisionNumber} (Addendum)` : `Revision ${rev.revisionNumber}`,
            item.vehicle,
            item.advisorName,
            item.meal,
            item.timeCreated,
            item.proceededAt,
            `Processed by ${rev.officerName}`,
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    for (const adj of snapshot.adjustments) {
      lines.push(
        [
          'Adjustment',
          '—',
          adj.vehicle,
          adj.officerName,
          `${adj.oldMeal} (${adj.oldStatus}) -> ${adj.newMeal} (${adj.newStatus})`,
          adj.timeDisplay,
          adj.timeDisplay,
          adj.reason,
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    lines.push(
      [
        'Net Day Total',
        'All Proceeded',
        '—',
        '—',
        `Chicken: ${dayNetTotals.chicken} | Vegetable: ${dayNetTotals.vegetable} | Fish: ${dayNetTotals.fish}`,
        selectedDate,
        '—',
        `Grand Total: ${dayNetTotals.total}`,
      ]
        .map(csvEscape)
        .join(','),
    );

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lunch-record-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage(`CSV record exported for ${selectedDate}.`);
  }

  return (
    <main className="main-container">
      {/* Print-Only Header */}
      <div
        className="print-only"
        style={{ borderBottom: '2px solid #000000', paddingBottom: '8pt', marginBottom: '10pt' }}
      >
        <div className="flex-between">
          <div>
            <div className="t-label" style={{ textTransform: 'uppercase' }}>
              Lunch Request Manager · Official Finance Record
            </div>
            <h2 className="t-h1">{snapshot?.branch.branchName ?? 'Colombo Service Centre'}</h2>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="t-label">Record Date</div>
            <div className="t-mono t-h2">{selectedDate}</div>
            <div className="t-meta">Asia/Colombo</div>
          </div>
        </div>
      </div>

      {/* Screen Header Bar */}
      <div className="flex-between no-print">
        <div className="flex-row">
          <h1 className="t-h1">Daily Lunch Record</h1>
          <span className="badge badge-locked">
            <LockIcon size={14} />
            <span>Read-only · Proceeded requests only</span>
          </span>
        </div>

        <div className="flex-row">
          <InputDatePicker
            value={selectedDate}
            max={today}
            onChange={(d) => setSelectedDate(d)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setIsLoadingPreview((p) => !p)}
          >
            {isLoadingPreview ? 'Show loaded data' : 'Preview loading'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigatePrint(selectedDate)}
          >
            <PrinterIcon />
            <span>Print (A4)</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleExportCsv}>
            <DownloadIcon />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Before-15:30 Warning Banner */}
      {showCutoffWarning ? (
        <div role="alert" aria-live="polite" className="alert alert-warning no-print">
          <div className="alert-body" style={{ alignItems: 'center' }}>
            <WarningTriangleIcon />
            <span style={{ fontWeight: 600 }}>
              More meal requests may still arrive today. Check back at the end of the day.
            </span>
          </div>
          <span className="t-mono t-label tabular-nums">Report cutoff: {cutoffTime}</span>
        </div>
      ) : null}

      {/* Action Feedback Status */}
      {statusMessage ? (
        <div role="status" aria-live="polite" className="alert alert-success no-print">
          <span style={{ fontWeight: 600 }}>{statusMessage}</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 36, padding: '4px 12px' }}
            onClick={() => setStatusMessage(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* (1) Each Revision as Its Own Table with Revision Subtotal by Meal */}
      <div className="flex-col" style={{ gap: 14 }}>
        {isLoadingPreview ? (
          <section className="panel flex-col">
            <div className="skeleton-bar" style={{ width: '40%' }} />
            <div className="skeleton-bar" />
            <div className="skeleton-bar" />
            <div className="skeleton-bar" />
          </section>
        ) : revisions.length === 0 ? (
          <section className="panel">
            <span className="t-body" style={{ color: 'var(--text-muted)' }}>
              No proceeded batches were recorded for {selectedDate}.
            </span>
          </section>
        ) : (
          revisions.map((rev) => {
            const sub = computeMealCounts(rev.items);
            const title = rev.addendum
              ? `Revision ${rev.revisionNumber} (Addendum) — Processed by ${rev.officerName} at ${rev.timeDisplay}`
              : `Revision ${rev.revisionNumber} — Processed by ${rev.officerName} at ${rev.timeDisplay}`;

            return (
              <section key={rev.id} className="panel flex-col" style={{ gap: 10 }}>
                <div className="flex-between">
                  <div className="flex-row">
                    <h2 className="t-h2">{title}</h2>
                    {rev.addendum ? <AddendumChip /> : null}
                  </div>
                  <span
                    className="t-mono t-label tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Subtotal — Chicken: {sub.chicken} · Veg: {sub.vegetable} · Fish: {sub.fish} ·
                    Total: {sub.total}
                  </span>
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Vehicle number</th>
                        <th scope="col">Advisor</th>
                        <th scope="col">Meal</th>
                        <th scope="col">Time created</th>
                        <th scope="col">Proceeded at</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rev.items.map((item) => (
                        <tr key={item.requestId}>
                          <td>
                            <VehicleBadge
                              vehicle={item.vehicle}
                              repeatCount={repeatCounts[item.vehicle] ?? 0}
                            />
                          </td>
                          <td>{item.advisorName}</td>
                          <td>
                            <MealChip meal={item.meal} />
                          </td>
                          <td className="t-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {item.timeCreated}
                          </td>
                          <td className="t-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {item.proceededAt}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* (2) Adjustments Section with Reasons */}
      <section className="panel flex-col" style={{ gap: 10 }}>
        <div
          className="flex-between"
          style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}
        >
          <h2 className="t-h2">Adjustments</h2>
          <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
            Post-proceed changes logged by CR Officer
          </span>
        </div>

        {adjustments.length === 0 ? (
          <span className="t-body" style={{ color: 'var(--text-muted)' }}>
            No post-proceed adjustments recorded for this date.
          </span>
        ) : (
          <div className="flex-col">
            {adjustments.map((a) => (
              <div
                key={a.id}
                className="panel-subtle flex-between"
                style={{ padding: '10px 12px' }}
              >
                <div className="flex-row">
                  <span className="t-plate-table">{a.vehicle}</span>
                  <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                    {a.oldMeal} · {a.oldStatus} →{' '}
                    <strong style={{ color: 'var(--text)' }}>
                      {a.newMeal} · {a.newStatus}
                    </strong>
                  </span>
                  <span className="t-body">Reason: &ldquo;{a.reason}&rdquo;</span>
                </div>
                <span
                  className="t-mono t-meta tabular-nums"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {a.officerName} · {a.timeDisplay}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* (3) Current Total for the Day by Meal */}
      <section className="panel-primary flex-between">
        <div className="flex-col" style={{ gap: 2 }}>
          <span className="t-label" style={{ opacity: 0.9 }}>
            Net proceeded meals
          </span>
          <h2 className="t-h2" style={{ color: 'inherit' }}>
            Current total for the day
          </h2>
        </div>

        <div className="flex-row" style={{ gap: 10 }}>
          <div className="chip chip-chicken" style={{ padding: '6px 12px', background: 'var(--surface)' }}>
            <span>Chicken:</span>
            <span className="t-mono tabular-nums">{dayNetTotals.chicken}</span>
          </div>
          <div className="chip chip-veg" style={{ padding: '6px 12px', background: 'var(--surface)' }}>
            <span>Vegetable:</span>
            <span className="t-mono tabular-nums">{dayNetTotals.vegetable}</span>
          </div>
          <div className="chip chip-fish" style={{ padding: '6px 12px', background: 'var(--surface)' }}>
            <span>Fish:</span>
            <span className="t-mono tabular-nums">{dayNetTotals.fish}</span>
          </div>
          <div
            className="badge"
            style={{
              padding: '6px 12px',
              background: 'var(--primary-active)',
              color: 'var(--on-primary)',
              border: '1px solid rgba(255,255,255,0.35)',
            }}
          >
            <span>Grand Total:</span>
            <span className="t-mono tabular-nums" style={{ fontSize: '1rem' }}>
              {dayNetTotals.total}
            </span>
          </div>
        </div>
      </section>

      {/* Print-Only Footer */}
      <footer
        className="print-only"
        style={{ borderTop: '1px solid #000000', paddingTop: '8pt', marginTop: '14pt' }}
      >
        <div className="flex-between">
          <span className="t-body">
            {snapshot?.branch.branchName ?? 'Colombo Service Centre'} — Lunch Request Manager
          </span>
          <span className="t-mono t-meta">
            Generated on {formatColomboDateTime(api.getNow())} (Asia/Colombo)
          </span>
        </div>
      </footer>
    </main>
  );
}
