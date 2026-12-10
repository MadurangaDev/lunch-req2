import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import { InputDatePicker } from '../components/DatePicker.tsx';
import { ChevronLeftIcon, PrinterIcon } from '../components/Icons.tsx';
import { formatColomboDateTime } from '../domain/clock.ts';
import { computeMealCounts, getRepeatCountsByVehicle } from '../domain/rules.ts';
import { DailySnapshot } from '../domain/types.ts';

export interface A4PrintLayoutPageProps {
  api: LunchApi;
  initialDate: string;
  today: string;
  onDateChange: (nextDate: string) => void;
  onBack: () => void;
}

export function A4PrintLayoutPage({
  api,
  initialDate,
  today,
  onDateChange,
  onBack,
}: A4PrintLayoutPageProps) {
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [snapshot, setSnapshot] = useState<DailySnapshot | null>(null);

  useEffect(() => {
    setSelectedDate(initialDate);
  }, [initialDate]);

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

  const repeatCounts = useMemo(
    () => getRepeatCountsByVehicle(requests, selectedDate),
    [requests, selectedDate],
  );
  const proceededCurrent = useMemo(
    () => requests.filter((r) => r.status === 'Proceeded'),
    [requests],
  );
  const dayNetTotals = useMemo(() => computeMealCounts(proceededCurrent), [proceededCurrent]);

  const handleDateChange = (next: string) => {
    setSelectedDate(next);
    onDateChange(next);
  };

  return (
    <div style={{ background: '#FFFFFF', color: '#000000', minHeight: '100vh' }}>
      {/* Non-printing Utility Toolbar */}
      <div
        className="no-print"
        style={{
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface-subtle)',
          padding: '10px 20px',
        }}
      >
        <div
          className="flex-between"
          style={{ maxWidth: 794, margin: '0 auto', gap: 12 }}
        >
          <div className="flex-row">
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              <ChevronLeftIcon />
              <span>Back</span>
            </button>
            <InputDatePicker
              value={selectedDate}
              max={today}
              onChange={handleDateChange}
              label="Record date:"
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.print()}
          >
            <PrinterIcon />
            <span>Print A4</span>
          </button>
        </div>
      </div>

      {/* Printable A4 Portrait Sheet */}
      <div className="a4-sheet">
        <div className="flex-col" style={{ gap: 18 }}>
          {/* Print Document Header */}
          <header
            className="flex-between"
            style={{
              borderBottom: '2px solid #000000',
              paddingBottom: 12,
              alignItems: 'flex-start',
            }}
          >
            <div className="flex-col" style={{ gap: 2 }}>
              <span
                className="t-label"
                style={{ textTransform: 'uppercase', color: '#333333' }}
              >
                Lunch Request Manager · Official Finance Record
              </span>
              <h1 className="t-h1" style={{ color: '#000000' }}>
                {snapshot?.branch.branchName ?? 'Colombo Service Centre'}
              </h1>
            </div>
            <div
              className="flex-col"
              style={{ alignItems: 'flex-end', textAlign: 'right', gap: 2 }}
            >
              <span className="t-label" style={{ color: '#333333' }}>
                Record Date
              </span>
              <span className="t-plate-hero" style={{ color: '#000000' }}>
                {selectedDate}
              </span>
              <span className="t-meta" style={{ color: '#333333' }}>
                Asia/Colombo
              </span>
            </div>
          </header>

          {/* Revisions */}
          {revisions.length === 0 ? (
            <section
              style={{
                border: '1px solid #000000',
                padding: '14px 16px',
                background: '#FFFFFF',
              }}
            >
              <p className="t-body" style={{ margin: 0, color: '#000000' }}>
                No proceeded revision batches recorded for {selectedDate}.
              </p>
            </section>
          ) : (
            revisions.map((rev) => {
              const counts = computeMealCounts(rev.items);
              return (
                <section key={rev.id} className="flex-col" style={{ gap: 6 }}>
                  <div
                    className="flex-between"
                    style={{ borderBottom: '1px solid #000000', paddingBottom: 4 }}
                  >
                    <h2 className="t-h2" style={{ color: '#000000' }}>
                      Revision {rev.revisionNumber}
                      {rev.addendum ? ' (Addendum)' : ''} — Processed by {rev.officerName} at{' '}
                      {rev.timeDisplay}
                    </h2>
                    <span className="t-mono t-label tabular-nums" style={{ color: '#000000' }}>
                      {rev.items.length} {rev.items.length === 1 ? 'request' : 'requests'}
                    </span>
                  </div>

                  <table className="data-table print-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Vehicle number</th>
                        <th scope="col">Advisor</th>
                        <th scope="col">Meal</th>
                        <th scope="col">Created</th>
                        <th scope="col">Proceeded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rev.items.map((item, idx) => {
                        const repeatCount = repeatCounts[item.vehicle] ?? 0;
                        return (
                          <tr key={item.requestId}>
                            <td className="t-mono tabular-nums">{idx + 1}</td>
                            <td className="t-plate-table">
                              {item.vehicle}{' '}
                              {repeatCount > 1 && (
                                <span
                                  className="badge badge-repeat"
                                  style={{
                                    borderColor: '#000000',
                                    color: '#000000',
                                    background: '#FFFFFF',
                                  }}
                                >
                                  ×{repeatCount}
                                </span>
                              )}
                            </td>
                            <td>{item.advisorName}</td>
                            <td style={{ fontWeight: 600 }}>{item.meal}</td>
                            <td className="t-mono tabular-nums">{item.timeCreated}</td>
                            <td className="t-mono tabular-nums">{item.proceededAt}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td
                          colSpan={6}
                          className="t-mono t-label tabular-nums"
                          style={{
                            textAlign: 'right',
                            background: '#F0F3F3',
                            color: '#000000',
                          }}
                        >
                          Revision {rev.revisionNumber} Subtotal — Chicken: {counts.chicken} |
                          Vegetable: {counts.vegetable} | Fish: {counts.fish} | Total: {counts.total}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </section>
              );
            })
          )}

          {/* Adjustments Section with Reasons */}
          {adjustments.length > 0 && (
            <section className="flex-col" style={{ gap: 6 }}>
              <div style={{ borderBottom: '1px solid #000000', paddingBottom: 4 }}>
                <h2 className="t-h2" style={{ color: '#000000' }}>
                  Adjustments
                </h2>
              </div>

              <table className="data-table print-table">
                <thead>
                  <tr>
                    <th scope="col">Vehicle</th>
                    <th scope="col">Old → New</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Officer &amp; Time</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td className="t-plate-table">{adj.vehicle}</td>
                      <td>
                        {adj.oldStatus === adj.newStatus
                          ? `${adj.oldMeal} → ${adj.newMeal}`
                          : `${adj.oldMeal} (${adj.oldStatus}) → ${adj.newMeal} (${adj.newStatus})`}
                      </td>
                      <td>{adj.reason}</td>
                      <td className="t-mono tabular-nums">
                        {adj.officerName} · {adj.timeDisplay}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Day Totals by Meal */}
          <section
            className="flex-between"
            style={{
              border: '2px solid #000000',
              padding: '12px 16px',
              background: '#F0F3F3',
            }}
          >
            <div className="flex-col" style={{ gap: 2 }}>
              <span className="t-label" style={{ textTransform: 'uppercase', color: '#000000' }}>
                Daily Summary (Net Proceeded)
              </span>
              <h2 className="t-h2" style={{ color: '#000000' }}>
                Day totals by meal
              </h2>
            </div>

            <div
              className="flex-row t-mono tabular-nums"
              style={{ gap: 18, fontSize: '0.9375rem', color: '#000000' }}
            >
              <span>
                Chicken: <strong>{dayNetTotals.chicken}</strong>
              </span>
              <span>
                Vegetable: <strong>{dayNetTotals.vegetable}</strong>
              </span>
              <span>
                Fish: <strong>{dayNetTotals.fish}</strong>
              </span>
              <span
                style={{
                  borderLeft: '2px solid #000000',
                  paddingLeft: 14,
                  fontWeight: 700,
                  fontSize: '1.0625rem',
                }}
              >
                Total: {dayNetTotals.total}
              </span>
            </div>
          </section>
        </div>

        {/* Print Footer */}
        <footer
          className="flex-between"
          style={{
            borderTop: '1px solid #666666',
            paddingTop: 8,
            marginTop: 20,
            color: '#000000',
          }}
        >
          <span className="t-body">
            {snapshot?.branch.branchName ?? 'Colombo Service Centre'} — Lunch Request Manager
          </span>
          <span className="t-mono t-label tabular-nums">
            Generated on {formatColomboDateTime(api.getNow())} (Asia/Colombo)
          </span>
        </footer>
      </div>
    </div>
  );
}
