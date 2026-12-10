import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import { StepperDatePicker } from '../components/DatePicker.tsx';
import {
  AlertCircleIcon,
  BellIcon,
  SoundOffIcon,
  SoundOnIcon,
} from '../components/Icons.tsx';
import { ConnectionState, LiveIndicator } from '../components/LiveIndicator.tsx';
import { MealChip } from '../components/MealChip.tsx';
import { Drawer, Modal } from '../components/ModalDrawer.tsx';
import { AddendumChip, StatusChip } from '../components/StatusChip.tsx';
import { Toast } from '../components/Toast.tsx';
import { VehicleBadge } from '../components/VehicleBadge.tsx';
import { formatColomboDateTime, formatColomboTime } from '../domain/clock.ts';
import {
  computeAdvisorMatrix,
  computeMealCounts,
  ConflictError,
  DomainError,
  getRepeatCountsByVehicle,
} from '../domain/rules.ts';
import {
  DailySnapshot,
  LunchRequest,
  MealType,
  MEAL_TYPES,
  User,
} from '../domain/types.ts';
import { normalizeVehicleNumber } from '../domain/vehicle.ts';

function playChimeTone() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc1.frequency.setValueAtTime(880, now + 0.11); // A5
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);
    window.setTimeout(() => void ctx.close(), 500);
  } catch {
    // Ignore audio context restrictions
  }
}

export interface CrDashboardPageProps {
  api: LunchApi;
  currentUser: User;
  today: string;
  onExposeSoundButton?: (node: React.ReactNode) => void;
  onNavigateRoute: (hashRoute: string) => void;
}

export function CrDashboardPage({
  api,
  currentUser,
  today,
  onExposeSoundButton,
  onNavigateRoute,
}: CrDashboardPageProps) {
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [snapshot, setSnapshot] = useState<DailySnapshot | null>(null);
  const [advisors, setAdvisors] = useState<User[]>([]);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);

  // Connection & Audio state
  const [connectionState, setConnectionState] = useState<ConnectionState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'live',
  );
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>(() =>
    formatColomboTime(api.getNow()),
  );
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  // New-request grouped banner (within 10s)
  const [notifCount, setNotifCount] = useState<number>(0);
  const [notifAddendumCount, setNotifAddendumCount] = useState<number>(0);
  const [nothingPendingMsg, setNothingPendingMsg] = useState<boolean>(false);
  const notifWindowTimerRef = useRef<number | null>(null);

  // Filters & Revision tabs
  const [revisionFilter, setRevisionFilter] = useState<string>('all');
  const [filterVehicle, setFilterVehicle] = useState<string>('');
  const [filterAdvisor, setFilterAdvisor] = useState<string>('');
  const [filterMeal, setFilterMeal] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  // Inline edit for Pending rows (CR can edit/cancel any Pending request)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVehicle, setEditVehicle] = useState<string>('');
  const [editMeal, setEditMeal] = useState<MealType>('Chicken');
  const [editError, setEditError] = useState<string | null>(null);

  // Modals & Drawers
  const [proceedModalOpen, setProceedModalOpen] = useState<boolean>(false);
  const [adjustingReq, setAdjustingReq] = useState<LunchRequest | null>(null);
  const [adjMeal, setAdjMeal] = useState<MealType>('Chicken');
  const [adjStatus, setAdjStatus] = useState<'Proceeded' | 'Cancelled'>('Proceeded');
  const [adjReason, setAdjReason] = useState<string>('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [auditReq, setAuditReq] = useState<LunchRequest | null>(null);
  const [conflictReq, setConflictReq] = useState<LunchRequest | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const proceedCancelBtnRef = useRef<HTMLButtonElement>(null);
  const adjustReasonRef = useRef<HTMLTextAreaElement>(null);
  const auditCloseBtnRef = useRef<HTMLButtonElement>(null);
  const conflictBtnRef = useRef<HTMLButtonElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const loadSnapshot = useCallback(async () => {
    const [snap, users] = await Promise.all([
      api.getDailySnapshot(selectedDate),
      api.listUsers(),
    ]);
    setSnapshot(snap);
    setAdvisors(users.filter((u) => u.role === 'Advisor' && u.active));
    setLastUpdatedTime(formatColomboTime(api.getNow()));
  }, [api, selectedDate]);

  useEffect(() => {
    setRevisionFilter('all');
    setEditingId(null);
    void loadSnapshot();
  }, [loadSnapshot]);

  // First click unlocks audio
  useEffect(() => {
    function unlock() {
      setAudioUnlocked(true);
    }
    document.addEventListener('click', unlock, { once: true });
    return () => document.removeEventListener('click', unlock);
  }, []);

  // Online / offline browser listeners
  useEffect(() => {
    function onOnline() {
      setConnectionState('live');
      void loadSnapshot();
    }
    function onOffline() {
      setConnectionState('offline');
    }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadSnapshot]);

  // Cross-tab BroadcastChannel + local subscription
  useEffect(() => {
    return api.subscribe((evt) => {
      if (connectionState === 'offline') return;
      if (evt.serviceDate === selectedDate) {
        void loadSnapshot();
        if (evt.type === 'REQUEST_CREATED') {
          setNotifCount((prev) => prev + 1);
          if (evt.addendum) {
            setNotifAddendumCount((prev) => prev + 1);
          }
          if (notifWindowTimerRef.current) {
            window.clearTimeout(notifWindowTimerRef.current);
          }
          notifWindowTimerRef.current = window.setTimeout(() => {
            // Reset 10-second grouping window after inactivity if acknowledged later
          }, 10_000);
          if (audioUnlocked && !soundMuted) {
            playChimeTone();
          }
        }
      }
    });
  }, [api, audioUnlocked, connectionState, loadSnapshot, selectedDate, soundMuted]);

  // Expose Sound Toggle button to TopBar
  useEffect(() => {
    if (!onExposeSoundButton) return;
    const label = !audioUnlocked
      ? 'Click anywhere once to enable sound'
      : soundMuted
        ? 'Sound muted'
        : 'Sound on';
    onExposeSoundButton(
      <button
        type="button"
        className="btn btn-secondary"
        aria-pressed={audioUnlocked && soundMuted}
        title="Toggle new-request sound alerts"
        onClick={() => {
          setAudioUnlocked(true);
          setSoundMuted((prev) => !prev);
        }}
      >
        {audioUnlocked && !soundMuted ? <SoundOnIcon /> : <SoundOffIcon />}
        <span>{label}</span>
      </button>,
    );
    return () => onExposeSoundButton(null);
  }, [audioUnlocked, soundMuted, onExposeSoundButton]);

  const requests = snapshot?.requests ?? [];
  const revisions = snapshot?.revisions ?? [];
  const adjustments = snapshot?.adjustments ?? [];

  const activeRequests = useMemo(
    () => requests.filter((r) => r.status !== 'Cancelled'),
    [requests],
  );
  const mealCounts = useMemo(() => computeMealCounts(activeRequests), [activeRequests]);
  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'Pending'),
    [requests],
  );
  const proceededRequests = useMemo(
    () => requests.filter((r) => r.status === 'Proceeded'),
    [requests],
  );

  const advisorMatrix = useMemo(
    () => computeAdvisorMatrix(requests, advisors),
    [requests, advisors],
  );
  const matrixTotals = useMemo(() => {
    return advisorMatrix.reduce(
      (acc, row) => ({
        chicken: acc.chicken + row.chicken,
        vegetable: acc.vegetable + row.vegetable,
        fish: acc.fish + row.fish,
        total: acc.total + row.total,
      }),
      { chicken: 0, vegetable: 0, fish: 0, total: 0 },
    );
  }, [advisorMatrix]);

  const repeatCounts = useMemo(
    () => getRepeatCountsByVehicle(requests, selectedDate),
    [requests, selectedDate],
  );

  const scopedForSubtotal = useMemo(() => {
    if (revisionFilter === 'all') return activeRequests;
    return activeRequests.filter((r) => r.revisionId === revisionFilter);
  }, [activeRequests, revisionFilter]);

  const scopedSubtotal = useMemo(
    () => computeMealCounts(scopedForSubtotal),
    [scopedForSubtotal],
  );

  const filteredRequests = useMemo(() => {
    const fVeh = filterVehicle.trim().toUpperCase();
    return requests.filter((r) => {
      if (revisionFilter !== 'all' && r.revisionId !== revisionFilter) return false;
      if (fVeh && !r.vehicle.includes(fVeh)) return false;
      if (filterAdvisor && r.advisorName !== filterAdvisor) return false;
      if (filterMeal && r.meal !== filterMeal) return false;
      if (filterStatus && r.status !== filterStatus) return false;
      return true;
    });
  }, [requests, revisionFilter, filterVehicle, filterAdvisor, filterMeal, filterStatus]);

  function handleCycleConnectionState() {
    setConnectionState((prev) =>
      prev === 'live' ? 'reconnecting' : prev === 'reconnecting' ? 'offline' : 'live',
    );
  }

  async function handleSimulateIncoming() {
    const advisor = advisors[0];
    if (!advisor) return;
    const suffix = String(Math.floor(1000 + Math.random() * 8999));
    try {
      await api.createRequest({
        serviceDate: selectedDate,
        rawVehicle: `CAR-${suffix}`,
        meal: MEAL_TYPES[Math.floor(Math.random() * MEAL_TYPES.length)],
        actorId: advisor.id,
      });
    } catch (err) {
      if (err instanceof DomainError) showToast(err.message);
    }
  }

  function handleClickMarkProceeded() {
    if (pendingRequests.length === 0) {
      setNothingPendingMsg(true);
      return;
    }
    setNothingPendingMsg(false);
    setProceedModalOpen(true);
  }

  async function handleConfirmProceedAll() {
    try {
      const res = await api.proceedAll({
        serviceDate: selectedDate,
        actorId: currentUser.id,
      });
      setProceedModalOpen(false);
      if (!res.created) {
        setNothingPendingMsg(true);
      } else if (res.revision) {
        showToast(`Revision ${res.revision.revisionNumber} created.`);
      }
      await loadSnapshot();
    } catch (err) {
      setProceedModalOpen(false);
      if (err instanceof DomainError) showToast(err.message);
    }
  }

  async function handleSavePendingEdit(req: LunchRequest) {
    setEditError(null);
    try {
      const updated = await api.editRequest({
        requestId: req.id,
        rawVehicle: editVehicle,
        meal: editMeal,
        expectedVersion: req.version,
        actorId: currentUser.id,
      });
      setEditingId(null);
      await loadSnapshot();
      showToast(`${updated.vehicle} updated`);
    } catch (err) {
      if (err instanceof ConflictError) {
        setEditingId(null);
        setConflictReq(err.currentRequest);
      } else if (err instanceof DomainError) {
        setEditError(err.message);
      }
    }
  }

  async function handleCancelPending(req: LunchRequest) {
    try {
      await api.cancelRequest({
        requestId: req.id,
        expectedVersion: req.version,
        actorId: currentUser.id,
      });
      if (editingId === req.id) setEditingId(null);
      await loadSnapshot();
      showToast(`${req.vehicle} cancelled`);
    } catch (err) {
      if (err instanceof ConflictError) {
        setConflictReq(err.currentRequest);
      } else if (err instanceof DomainError) {
        showToast(err.message);
      }
    }
  }

  function openAdjustModal(req: LunchRequest) {
    setAdjustingReq(req);
    setAdjMeal(req.meal);
    setAdjStatus('Proceeded');
    setAdjReason('');
    setAdjError(null);
  }

  async function handleSaveAdjustment() {
    if (!adjustingReq) return;
    if (adjReason.trim().length < 5) {
      setAdjError('Please enter at least 5 characters explaining this adjustment.');
      adjustReasonRef.current?.focus();
      return;
    }
    try {
      await api.adjustRequest({
        requestId: adjustingReq.id,
        newMeal: adjMeal,
        newStatus: adjStatus,
        reason: adjReason,
        expectedVersion: adjustingReq.version,
        actorId: currentUser.id,
      });
      setAdjustingReq(null);
      await loadSnapshot();
      showToast(`Adjustment saved for ${adjustingReq.vehicle}`);
    } catch (err) {
      if (err instanceof ConflictError) {
        setAdjustingReq(null);
        setConflictReq(err.currentRequest);
      } else if (err instanceof DomainError) {
        setAdjError(err.message);
      }
    }
  }

  const nextRevNumber =
    revisions.reduce((m, r) => Math.max(m, r.revisionNumber), 0) + 1;
  const pendingCounts = computeMealCounts(pendingRequests);
  const activeRevisionObj = revisions.find((r) => r.id === revisionFilter);

  return (
    <>
      <main className="main-container no-print">
        {/* Toolbar Row */}
        <div className="flex-between">
          <div className="flex-row" style={{ gap: 12 }}>
            <h1 className="t-h1">CR Operations Hub</h1>
            <StepperDatePicker
              value={selectedDate}
              today={today}
              onChange={(d) => setSelectedDate(d)}
            />
            <LiveIndicator
              state={connectionState}
              lastUpdatedTime={lastUpdatedTime}
              onClick={handleCycleConnectionState}
            />
          </div>

          <div className="flex-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigateRoute('#/tray')}
            >
              Tray Helper
            </button>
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
              onClick={() => void handleSimulateIncoming()}
            >
              <BellIcon />
              <span>Simulate new request</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleClickMarkProceeded}
            >
              <span>Mark all as proceeded</span>
              <span className="badge badge-pending tabular-nums">{pendingRequests.length}</span>
            </button>
          </div>
        </div>

        {/* Offline Banner */}
        {connectionState === 'offline' ? (
          <div role="alert" aria-live="assertive" className="alert alert-error">
            <div className="alert-body">
              <AlertCircleIcon />
              <span>
                <strong>Offline:</strong> Live updates paused. Data may be out of date.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 12px' }}
              onClick={() => {
                setConnectionState('live');
                void loadSnapshot();
              }}
            >
              Reconnect
            </button>
          </div>
        ) : null}

        {/* New-Request Notification Banner */}
        {notifCount > 0 ? (
          <div role="status" aria-live="polite" className="alert alert-addendum">
            <div className="alert-body" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <SoundOnIcon />
              <span style={{ fontWeight: 600 }}>
                {notifCount} new {notifCount === 1 ? 'request' : 'requests'} arrived in the last 10s
              </span>
              {notifAddendumCount > 0 ? (
                <span className="badge badge-addendum" style={{ background: 'var(--surface)' }}>
                  Includes {notifAddendumCount} Addendum
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 12px' }}
              onClick={() => {
                setNotifCount(0);
                setNotifAddendumCount(0);
              }}
            >
              Acknowledge
            </button>
          </div>
        ) : null}

        {/* Info Banner when Nothing Pending */}
        {nothingPendingMsg ? (
          <div role="status" aria-live="polite" className="alert alert-info">
            <span style={{ fontWeight: 600 }}>Nothing pending – no revision created.</span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: 36, padding: '4px 12px' }}
              onClick={() => setNothingPendingMsg(false)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Single Compact Status Strip */}
        <section aria-label="Daily meal and status summary" className="status-strip">
          <div className="status-strip-item">
            <MealChip meal="Chicken" />
            <span className="status-strip-count chip-chicken">{mealCounts.chicken}</span>
          </div>
          <div className="status-strip-item">
            <MealChip meal="Vegetable" />
            <span className="status-strip-count chip-veg">{mealCounts.vegetable}</span>
          </div>
          <div className="status-strip-item">
            <MealChip meal="Fish" />
            <span className="status-strip-count chip-fish">{mealCounts.fish}</span>
          </div>

          <span className="topbar-divider" aria-hidden="true" />

          <div className="status-strip-item">
            <StatusChip status="Pending" />
            <span className="status-strip-count badge-pending">{pendingRequests.length}</span>
          </div>
          <div className="status-strip-item">
            <StatusChip status="Proceeded" />
            <span className="status-strip-count badge-proceeded">{proceededRequests.length}</span>
          </div>
        </section>

        {/* Meals by Advisor Matrix + Revision Tabs */}
        <div className="grid-12" style={{ alignItems: 'start' }}>
          {/* Compact Meals by Advisor Matrix */}
          <section className="panel col-5 flex-col" style={{ gap: 10 }}>
            <div className="flex-between">
              <h2 className="t-h2">Meals by advisor</h2>
              <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
                Excludes cancelled
              </span>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Advisor</th>
                    <th scope="col" style={{ textAlign: 'right', color: 'var(--meal-chicken)' }}>
                      Chicken
                    </th>
                    <th scope="col" style={{ textAlign: 'right', color: 'var(--meal-veg)' }}>
                      Veg
                    </th>
                    <th scope="col" style={{ textAlign: 'right', color: 'var(--meal-fish)' }}>
                      Fish
                    </th>
                    <th scope="col" style={{ textAlign: 'right', color: 'var(--text)' }}>
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {advisorMatrix.map((row) => (
                    <tr key={row.advisorId}>
                      <td>{row.advisorName}</td>
                      <td className="t-mono tabular-nums" style={{ textAlign: 'right' }}>
                        {row.chicken}
                      </td>
                      <td className="t-mono tabular-nums" style={{ textAlign: 'right' }}>
                        {row.vegetable}
                      </td>
                      <td className="t-mono tabular-nums" style={{ textAlign: 'right' }}>
                        {row.fish}
                      </td>
                      <td
                        className="t-mono tabular-nums"
                        style={{ textAlign: 'right', color: 'var(--primary)', fontWeight: 700 }}
                      >
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot style={{ background: 'var(--surface-subtle)', fontWeight: 700 }}>
                  <tr>
                    <td style={{ padding: '8px 10px' }}>Totals</td>
                    <td className="t-mono tabular-nums" style={{ textAlign: 'right', padding: '8px 10px' }}>
                      {matrixTotals.chicken}
                    </td>
                    <td className="t-mono tabular-nums" style={{ textAlign: 'right', padding: '8px 10px' }}>
                      {matrixTotals.vegetable}
                    </td>
                    <td className="t-mono tabular-nums" style={{ textAlign: 'right', padding: '8px 10px' }}>
                      {matrixTotals.fish}
                    </td>
                    <td
                      className="t-mono tabular-nums"
                      style={{
                        textAlign: 'right',
                        padding: '8px 10px',
                        color: 'var(--primary)',
                      }}
                    >
                      {matrixTotals.total}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Revision Batches Summary */}
          <section className="panel col-7 flex-col" style={{ gap: 10 }}>
            <div className="flex-between">
              <h2 className="t-h2">Numbered revisions</h2>
              <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
                Original batch contents are immutable
              </span>
            </div>
            <div className="flex-row" role="tablist" aria-label="Revision filter">
              <button
                type="button"
                role="tab"
                aria-selected={revisionFilter === 'all'}
                className={`btn ${revisionFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setRevisionFilter('all')}
              >
                All Requests
              </button>
              {revisions.map((rev) => {
                const selected = revisionFilter === rev.id;
                const label = rev.addendum
                  ? `Revision ${rev.revisionNumber} (Addendum) – ${rev.timeDisplay}`
                  : `Revision ${rev.revisionNumber} – by ${rev.officerName} at ${rev.timeDisplay}`;
                return (
                  <button
                    key={rev.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`btn ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setRevisionFilter(rev.id)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="panel-subtle flex-between" style={{ padding: '10px 12px' }}>
              <span className="t-label">
                {revisionFilter === 'all'
                  ? 'Showing all active requests for this date'
                  : `Subtotal for ${activeRevisionObj?.label ?? 'Revision'}`}
              </span>
              <span
                className="t-mono t-label tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                Chicken: {scopedSubtotal.chicken} · Veg: {scopedSubtotal.vegetable} · Fish:{' '}
                {scopedSubtotal.fish} · Total: {scopedSubtotal.total}
              </span>
            </div>
          </section>
        </div>

        {/* Main Requests Table with Filters */}
        <section className="panel flex-col" style={{ gap: 12 }}>
          <div className="flex-between">
            <h2 className="t-h2">All lunch requests</h2>

            <div className="flex-row">
              <input
                type="text"
                placeholder="Search vehicle (e.g. CAB)"
                aria-label="Filter by vehicle number"
                value={filterVehicle}
                onChange={(e) => setFilterVehicle(e.target.value)}
                className="input t-mono"
                style={{ width: 210, minHeight: 40, textTransform: 'uppercase' }}
              />
              <select
                aria-label="Filter by advisor"
                value={filterAdvisor}
                onChange={(e) => setFilterAdvisor(e.target.value)}
                className="select"
                style={{ width: 170, minHeight: 40 }}
              >
                <option value="">All advisors</option>
                {advisors.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by meal"
                value={filterMeal}
                onChange={(e) => setFilterMeal(e.target.value)}
                className="select"
                style={{ width: 135, minHeight: 40 }}
              >
                <option value="">All meals</option>
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="select"
                style={{ width: 140, minHeight: 40 }}
              >
                <option value="">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="Proceeded">Proceeded</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Vehicle number</th>
                  <th scope="col">Advisor</th>
                  <th scope="col">Meal</th>
                  <th scope="col">Status</th>
                  <th scope="col">Revision</th>
                  <th scope="col">Addendum</th>
                  <th scope="col">Time created</th>
                  <th scope="col" style={{ textAlign: 'right' }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {isLoadingPreview ? (
                  [1, 2, 3, 4].map((n) => (
                    <tr key={n}>
                      <td colSpan={8}>
                        <div className="skeleton-bar" style={{ width: '100%' }} />
                      </td>
                    </tr>
                  ))
                ) : filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ color: 'var(--text-muted)', padding: '18px 10px' }}>
                      No lunch requests match the current filters for {selectedDate}.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((r) => {
                    const isCancelled = r.status === 'Cancelled';
                    const isEditing = editingId === r.id && r.status === 'Pending';

                    if (isEditing) {
                      return (
                        <tr key={r.id}>
                          <td>
                            <input
                              type="text"
                              aria-label="Edit vehicle number"
                              value={editVehicle}
                              onChange={(e) => {
                                setEditVehicle(normalizeVehicleNumber(e.target.value));
                                setEditError(null);
                              }}
                              className="input t-plate-table"
                              style={{ width: 145, minHeight: 40 }}
                            />
                            {editError ? (
                              <div className="t-meta" style={{ color: 'var(--error)', marginTop: 4 }}>
                                {editError}
                              </div>
                            ) : null}
                          </td>
                          <td>{r.advisorName}</td>
                          <td>
                            <select
                              aria-label="Edit meal"
                              value={editMeal}
                              onChange={(e) => setEditMeal(e.target.value as MealType)}
                              className="select"
                              style={{ width: 135, minHeight: 40 }}
                            >
                              {MEAL_TYPES.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <StatusChip status={r.status} />
                          </td>
                          <td className="t-mono" style={{ color: 'var(--text-muted)' }}>
                            {r.revisionNumber ? `Rev ${r.revisionNumber}` : '—'}
                          </td>
                          <td>
                            {r.addendum ? (
                              <AddendumChip />
                            ) : (
                              <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                                —
                              </span>
                            )}
                          </td>
                          <td className="t-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {r.timeCreated}
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() => void handleSavePendingEdit(r)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditError(null);
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <VehicleBadge
                            vehicle={r.vehicle}
                            repeatCount={repeatCounts[r.vehicle] ?? 0}
                            cancelled={isCancelled}
                          />
                        </td>
                        <td>{r.advisorName}</td>
                        <td>
                          <MealChip meal={r.meal} />
                        </td>
                        <td>
                          <StatusChip status={r.status} />
                        </td>
                        <td className="t-mono" style={{ color: 'var(--text-muted)' }}>
                          {r.revisionNumber ? `Rev ${r.revisionNumber}` : '—'}
                        </td>
                        <td>
                          {r.addendum ? (
                            <AddendumChip />
                          ) : (
                            <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                              —
                            </span>
                          )}
                        </td>
                        <td className="t-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {r.timeCreated}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div className="row-actions">
                            {r.status === 'Pending' ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => {
                                    setEditingId(r.id);
                                    setEditVehicle(r.vehicle);
                                    setEditMeal(r.meal);
                                    setEditError(null);
                                  }}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger"
                                  onClick={() => void handleCancelPending(r)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : null}
                            {r.status === 'Proceeded' ? (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ color: 'var(--primary)' }}
                                onClick={() => openAdjustModal(r)}
                              >
                                Adjust
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setAuditReq(r)}
                            >
                              Audit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Separate Adjustments Section */}
        <section className="panel flex-col" style={{ gap: 10 }}>
          <div className="flex-between">
            <h2 className="t-h2">Adjustments to proceeded requests</h2>
            <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
              Logged with reason and officer timestamp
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
      </main>

      {/* Print-Only B&W A4 Summary */}
      <section className="print-only">
        <h2 className="t-h1">
          {snapshot?.branch.branchName ?? 'Colombo Service Centre'} — CR Daily Operations Record
        </h2>
        <p className="t-body">
          Date: {selectedDate} (Asia/Colombo) · Prepared by {currentUser.name}
        </p>
        <table className="data-table" style={{ marginTop: '10pt' }}>
          <thead>
            <tr>
              <th scope="col">Vehicle</th>
              <th scope="col">Advisor</th>
              <th scope="col">Meal</th>
              <th scope="col">Status</th>
              <th scope="col">Revision</th>
              <th scope="col">Time</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="t-mono">{r.vehicle}</td>
                <td>{r.advisorName}</td>
                <td>{r.meal}</td>
                <td>{r.status}</td>
                <td className="t-mono">{r.revisionNumber ? `Rev ${r.revisionNumber}` : '—'}</td>
                <td className="t-mono">{r.timeCreated}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="t-meta" style={{ marginTop: '12pt' }}>
          Generated on {formatColomboDateTime(api.getNow())} (Asia/Colombo)
        </p>
      </section>

      {/* Confirm "Mark all as proceeded" Modal */}
      <Modal
        open={proceedModalOpen}
        onClose={() => setProceedModalOpen(false)}
        titleId="proceed-modal-title"
        initialFocusRef={proceedCancelBtnRef}
      >
        <h3 id="proceed-modal-title" className="t-h2">
          Mark {pendingRequests.length} pending{' '}
          {pendingRequests.length === 1 ? 'request' : 'requests'} as Revision {nextRevNumber}?
        </h3>
        <p className="t-body" style={{ margin: 0, color: 'var(--text-muted)' }}>
          This locks the pending requests into an immutable numbered batch for the kitchen.
        </p>
        <div className="panel-subtle t-mono t-body tabular-nums" style={{ fontWeight: 600 }}>
          Chicken: {pendingCounts.chicken} &nbsp;|&nbsp; Vegetable: {pendingCounts.vegetable}{' '}
          &nbsp;|&nbsp; Fish: {pendingCounts.fish}
        </div>
        <div className="flex-row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
          <button
            ref={proceedCancelBtnRef}
            type="button"
            className="btn btn-secondary"
            onClick={() => setProceedModalOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleConfirmProceedAll()}
          >
            Confirm &amp; proceed
          </button>
        </div>
      </Modal>

      {/* Adjust Proceeded Request Modal */}
      <Modal
        open={adjustingReq !== null}
        onClose={() => setAdjustingReq(null)}
        titleId="adjust-modal-title"
        initialFocusRef={adjustReasonRef}
      >
        <h3 id="adjust-modal-title" className="t-h2">
          Adjust proceeded request
        </h3>
        {adjustingReq ? (
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="panel-subtle flex-col" style={{ gap: 4 }}>
              <span className="t-label" style={{ color: 'var(--text-muted)' }}>
                Current (Old)
              </span>
              <span className="t-plate-table">{adjustingReq.vehicle}</span>
              <span className="t-body">Meal: {adjustingReq.meal}</span>
              <span className="t-body" style={{ color: 'var(--status-proceeded)' }}>
                Status: {adjustingReq.status}
              </span>
            </div>

            <div className="panel-subtle flex-col" style={{ gap: 6, borderColor: 'var(--primary)' }}>
              <span className="t-label" style={{ color: 'var(--primary)' }}>
                Updated (New)
              </span>
              <span className="t-plate-table">{adjustingReq.vehicle}</span>
              <select
                aria-label="New meal"
                value={adjMeal}
                onChange={(e) => {
                  setAdjMeal(e.target.value as MealType);
                  setAdjError(null);
                }}
                className="select"
                style={{ minHeight: 40 }}
              >
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="New status"
                value={adjStatus}
                onChange={(e) => {
                  setAdjStatus(e.target.value as 'Proceeded' | 'Cancelled');
                  setAdjError(null);
                }}
                className="select"
                style={{ minHeight: 40 }}
              >
                <option value="Proceeded">Keep Proceeded</option>
                <option value="Cancelled">Cancel Request</option>
              </select>
            </div>
          </div>
        ) : null}

        <div className="field-group">
          <div className="flex-between">
            <label htmlFor="adjust-reason-input" className="field-label">
              Reason (required)
            </label>
            <span
              className="t-mono t-meta tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              {adjReason.trim().length} / 5 min
            </span>
          </div>
          <textarea
            ref={adjustReasonRef}
            id="adjust-reason-input"
            rows={3}
            placeholder="e.g. Customer switched from Chicken to Fish before pickup"
            value={adjReason}
            onChange={(e) => {
              setAdjReason(e.target.value);
              if (e.target.value.trim().length >= 5) setAdjError(null);
            }}
            className={`textarea${adjError ? ' input-error' : ''}`}
          />
          {adjError ? (
            <span role="alert" aria-live="assertive" className="t-label" style={{ color: 'var(--error)' }}>
              {adjError}
            </span>
          ) : null}
        </div>

        <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setAdjustingReq(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSaveAdjustment()}
          >
            Save adjustment
          </button>
        </div>
      </Modal>

      {/* Audit History Drawer */}
      <Drawer
        open={auditReq !== null}
        onClose={() => setAuditReq(null)}
        titleId="audit-drawer-title"
        initialFocusRef={auditCloseBtnRef}
      >
        <div
          className="flex-between"
          style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}
        >
          <div className="flex-col" style={{ gap: 2 }}>
            <h3 id="audit-drawer-title" className="t-h2">
              Request audit history
            </h3>
            {auditReq ? (
              <span className="t-plate-table" style={{ color: 'var(--primary)' }}>
                {auditReq.vehicle} · {auditReq.advisorName}
              </span>
            ) : null}
          </div>
          <button
            ref={auditCloseBtnRef}
            type="button"
            className="btn btn-secondary"
            onClick={() => setAuditReq(null)}
          >
            Close
          </button>
        </div>

        {auditReq ? (
          <div className="flex-col">
            {auditReq.history.map((h) => (
              <div
                key={h.id}
                className="panel-subtle flex-col"
                style={{ gap: 4, padding: '10px 12px' }}
              >
                <div className="flex-between">
                  <span className="t-label">{h.event}</span>
                  <span
                    className="t-mono t-meta tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {h.timeDisplay}
                  </span>
                </div>
                <span className="t-body">{h.detail}</span>
                <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
                  By: {h.actorName}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </Drawer>

      {/* Conflict Modal */}
      <Modal
        open={conflictReq !== null}
        onClose={() => {
          setConflictReq(null);
          void loadSnapshot();
        }}
        titleId="cr-conflict-title"
        initialFocusRef={conflictBtnRef}
      >
        <div className="alert alert-error">
          <div className="alert-body">
            <AlertCircleIcon />
            <h3 id="cr-conflict-title" className="t-h3" style={{ color: 'var(--error)' }}>
              This request was changed by someone else. Here is the current version.
            </h3>
          </div>
        </div>
        {conflictReq ? (
          <div className="panel-subtle flex-between">
            <span className="t-plate-table">{conflictReq.vehicle}</span>
            <MealChip meal={conflictReq.meal} />
            <StatusChip status={conflictReq.status} />
          </div>
        ) : null}
        <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
          <button
            ref={conflictBtnRef}
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setConflictReq(null);
              void loadSnapshot();
            }}
          >
            Reload current list
          </button>
        </div>
      </Modal>

      <Toast message={toastMsg} />
    </>
  );
}
