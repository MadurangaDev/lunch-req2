import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdvisorHomeData, LunchApi, VehicleCheckResult } from '../api/LunchApi.ts';
import {
  AlertCircleIcon,
  UserIcon,
  WarningTriangleIcon,
} from '../components/Icons.tsx';
import { MealChip, MealIcon } from '../components/MealChip.tsx';
import { Modal } from '../components/ModalDrawer.tsx';
import { AddendumChip, StatusChip } from '../components/StatusChip.tsx';
import { Toast } from '../components/Toast.tsx';
import { ConflictError, DomainError } from '../domain/rules.ts';
import { LunchRequest, MealType, MEAL_TYPES, User } from '../domain/types.ts';
import { ACCEPTED_VEHICLE_FORMATS, normalizeVehicleNumber } from '../domain/vehicle.ts';

export interface AdvisorHomePageProps {
  api: LunchApi;
  currentUser: User;
  serviceDate: string;
}

const MEAL_SHORTCUTS: Record<MealType, string> = {
  Chicken: '1',
  Vegetable: '2',
  Fish: '3',
};

export function AdvisorHomePage({ api, currentUser, serviceDate }: AdvisorHomePageProps) {
  const [data, setData] = useState<AdvisorHomeData | null>(null);
  const [vehicleInput, setVehicleInput] = useState<string>('');
  const [selectedMeal, setSelectedMeal] = useState<MealType>('Chicken');
  const [vehicleError, setVehicleError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [dupCheck, setDupCheck] = useState<VehicleCheckResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Inline row editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVehicle, setEditVehicle] = useState<string>('');
  const [editMeal, setEditMeal] = useState<MealType>('Chicken');
  const [editError, setEditError] = useState<string | null>(null);

  // Toast & Conflict Modal
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [conflictRequest, setConflictRequest] = useState<LunchRequest | null>(null);

  const vehicleInputRef = useRef<HTMLInputElement>(null);
  const conflictReloadBtnRef = useRef<HTMLButtonElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const loadData = useCallback(async () => {
    const res = await api.getAdvisorHomeData(serviceDate, currentUser.id);
    setData(res);
  }, [api, currentUser.id, serviceDate]);

  useEffect(() => {
    void loadData();
    return api.subscribe((evt) => {
      if (evt.serviceDate === serviceDate) {
        void loadData();
      }
    });
  }, [api, loadData, serviceDate]);

  // Keyboard shortcuts 1/2/3 when outside text inputs/selects/textareas
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (conflictRequest) return;
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === '1') setSelectedMeal('Chicken');
      else if (e.key === '2') setSelectedMeal('Vegetable');
      else if (e.key === '3') setSelectedMeal('Fish');
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [conflictRequest]);

  function clearErrors() {
    setVehicleError(null);
    setLimitError(null);
    setDupCheck(null);
  }

  async function handleVehicleChange(raw: string) {
    const norm = normalizeVehicleNumber(raw);
    setVehicleInput(norm);
    clearErrors();
    if (norm.length >= 6) {
      const check = await api.checkVehicleForAdvisor(serviceDate, norm, currentUser.id);
      if (check.valid && check.limitReached) {
        setLimitError(
          `${check.normalizedVehicle} has reached the limit of ${data?.branch.maxMealsPerVehicle ?? 4} meals today.`,
        );
      }
    }
  }

  async function submitNewRequest(normalizedPlate: string, meal: MealType) {
    setSubmitting(true);
    try {
      const created = await api.createRequest({
        serviceDate,
        rawVehicle: normalizedPlate,
        meal,
        actorId: currentUser.id,
      });
      setVehicleInput('');
      clearErrors();
      await loadData();
      showToast(
        `${created.vehicle} – ${created.meal} added${created.addendum ? ' (Addendum)' : ''}`,
      );
      vehicleInputRef.current?.focus();
    } catch (err) {
      if (err instanceof DomainError) {
        if (err.code === 'LIMIT_REACHED') {
          setLimitError(err.message);
        } else {
          setVehicleError(err.message);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearErrors();
    const check = await api.checkVehicleForAdvisor(serviceDate, vehicleInput, currentUser.id);
    setVehicleInput(check.normalizedVehicle);

    if (!check.valid) {
      setVehicleError(
        `Use a valid Sri Lankan format: ${ACCEPTED_VEHICLE_FORMATS}.`,
      );
      return;
    }

    if (check.limitReached) {
      setLimitError(
        `${check.normalizedVehicle} has reached the limit of ${data?.branch.maxMealsPerVehicle ?? 4} meals today.`,
      );
      return;
    }

    if (check.hasAnyNonCancelled) {
      setDupCheck(check);
      return;
    }

    await submitNewRequest(check.normalizedVehicle, selectedMeal);
  }

  function handleOpenExistingFromDuplicate() {
    if (!dupCheck) return;
    if (dupCheck.myExistingPending) {
      setEditingId(dupCheck.myExistingPending.id);
      setEditVehicle(dupCheck.myExistingPending.vehicle);
      setEditMeal(dupCheck.myExistingPending.meal);
      setEditError(null);
      setDupCheck(null);
    } else if (dupCheck.myExistingProceeded) {
      setDupCheck(null);
      showToast(
        `${dupCheck.normalizedVehicle} is already Proceeded. Ask CR Officer to adjust if needed.`,
      );
    } else {
      setDupCheck(null);
      showToast(
        `${dupCheck.normalizedVehicle} already has ${dupCheck.activeCountToday} meal(s) logged on this branch today.`,
      );
    }
  }

  async function handleAddOneMoreMeal() {
    if (!dupCheck) return;
    const plate = dupCheck.normalizedVehicle;
    setDupCheck(null);
    await submitNewRequest(plate, selectedMeal);
  }

  async function handleSaveInlineEdit(req: LunchRequest) {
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
      await loadData();
      showToast(`${updated.vehicle} – ${updated.meal} updated`);
    } catch (err) {
      if (err instanceof ConflictError) {
        setEditingId(null);
        setConflictRequest(err.currentRequest);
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
      await loadData();
      showToast(`${req.vehicle} cancelled`);
    } catch (err) {
      if (err instanceof ConflictError) {
        setConflictRequest(err.currentRequest);
      } else if (err instanceof DomainError) {
        showToast(err.message);
      }
    }
  }

  const firstName = currentUser.name.split(' ')[0];
  const myRequests = data?.myRequests ?? [];

  return (
    <main className="main-container">
      {/* Prominent "Entering as" Banner + Single Stat Tile */}
      <div className="grid-12">
        <div className="panel-primary col-8 flex-between">
          <div className="flex-row" style={{ gap: 12 }}>
            <UserIcon size={24} />
            <h1 className="t-h1" style={{ color: 'var(--on-primary)' }}>
              Entering as: {currentUser.name}
            </h1>
          </div>
          <span className="t-body" style={{ color: 'var(--on-primary)' }}>
            Not {firstName}? Use Switch user above
          </span>
        </div>

        <div className="panel col-4 flex-between">
          <span className="t-body" style={{ fontWeight: 600 }}>
            Total meals requested today
          </span>
          <span className="t-plate-hero tabular-nums" style={{ color: 'var(--primary)' }}>
            {data ? data.branchTotalMeals : '—'}
          </span>
        </div>
      </div>

      {/* Two-Column Workspace */}
      <div className="grid-12" style={{ alignItems: 'start' }}>
        {/* Left Column: Fast Request Form Card */}
        <section className="panel col-5 flex-col" style={{ gap: 12 }}>
          <div className="flex-between">
            <h2 className="t-h2">New lunch request</h2>
            <span className="t-meta">1 meal per request</span>
          </div>

          {/* Addendum Warning Banner */}
          {data?.hasRevisions ? (
            <div className="alert alert-warning" role="status" aria-live="polite">
              <div className="alert-body">
                <WarningTriangleIcon />
                <span>
                  Today&apos;s list was already processed. This request will be sent as an
                  addendum.
                </span>
              </div>
            </div>
          ) : null}

          <form className="flex-col" style={{ gap: 12 }} onSubmit={(e) => void handleFormSubmit(e)} noValidate>
            {/* Vehicle Number Text Field */}
            <div className="field-group">
              <label htmlFor="vehicle-input" className="field-label">
                Vehicle number
              </label>
              <input
                ref={vehicleInputRef}
                id="vehicle-input"
                type="text"
                autoFocus
                autoComplete="off"
                placeholder="CAB-1234"
                value={vehicleInput}
                onChange={(e) => void handleVehicleChange(e.target.value)}
                aria-describedby="vehicle-error-box limit-error-box"
                className={`input input-plate${vehicleError ? ' input-error' : ''}`}
              />

              {/* Accepted Formats Helper: Visible ONLY on Error */}
              {vehicleError ? (
                <div
                  id="vehicle-error-box"
                  className="alert alert-error"
                  role="alert"
                  aria-live="assertive"
                >
                  <div className="alert-body">
                    <AlertCircleIcon />
                    <div className="flex-col" style={{ gap: 2 }}>
                      <strong>Invalid vehicle number format.</strong>
                      <span className="t-meta" style={{ color: 'var(--error)' }}>
                        {vehicleError}
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Limit Reached Error */}
              {limitError ? (
                <div
                  id="limit-error-box"
                  className="alert alert-error"
                  role="alert"
                  aria-live="assertive"
                >
                  <div className="alert-body">
                    <AlertCircleIcon />
                    <span>{limitError}</span>
                  </div>
                </div>
              ) : null}

              {/* Inline Duplicate Vehicle Warning Panel */}
              {dupCheck ? (
                <div
                  className="alert alert-warning"
                  role="region"
                  aria-live="polite"
                  aria-label="Duplicate vehicle warning"
                >
                  <div className="flex-col" style={{ width: '100%', gap: 8 }}>
                    <div className="alert-body">
                      <WarningTriangleIcon />
                      <strong>
                        {dupCheck.normalizedVehicle} already has {dupCheck.activeCountToday}{' '}
                        {dupCheck.activeCountToday === 1 ? 'meal' : 'meals'} today
                      </strong>
                    </div>

                    {dupCheck.myExistingPending || dupCheck.myExistingProceeded ? (
                      <div
                        className="panel"
                        style={{
                          padding: '8px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span className="t-plate-table">
                          {(dupCheck.myExistingPending ?? dupCheck.myExistingProceeded)!.vehicle}
                        </span>
                        <MealChip
                          meal={(dupCheck.myExistingPending ?? dupCheck.myExistingProceeded)!.meal}
                        />
                        <StatusChip
                          status={
                            (dupCheck.myExistingPending ?? dupCheck.myExistingProceeded)!.status
                          }
                        />
                      </div>
                    ) : (
                      <span className="t-meta" style={{ color: 'var(--status-warning)' }}>
                        Existing meal(s) were logged earlier on this branch today.
                      </span>
                    )}

                    <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!dupCheck.myExistingPending && !dupCheck.myExistingProceeded}
                        onClick={handleOpenExistingFromDuplicate}
                      >
                        Open existing request
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleAddOneMoreMeal()}
                      >
                        Add one more meal
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Meal Picker (3 fixed meals, keys 1/2/3 when outside text field) */}
            <div className="field-group">
              <span className="field-label">Select meal (1 per request · keys 1, 2, 3)</span>
              <div role="radiogroup" aria-label="Meal choice" className="meal-grid">
                {MEAL_TYPES.map((meal) => {
                  const checked = selectedMeal === meal;
                  return (
                    <button
                      key={meal}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      data-meal={meal}
                      className="meal-btn"
                      onClick={() => setSelectedMeal(meal)}
                    >
                      <span className="kbd-hint" aria-hidden="true">
                        {MEAL_SHORTCUTS[meal]}
                      </span>
                      <MealIcon meal={meal} size={20} />
                      <span>{meal}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-loading"
              style={{ width: '100%', minHeight: 44 }}
              disabled={submitting || Boolean(limitError)}
            >
              {submitting ? 'Saving…' : 'Submit request'}
            </button>
          </form>
        </section>

        {/* Right Column: My Requests Today (with Inline Row Edit) */}
        <section className="panel col-7 flex-col" style={{ gap: 12 }}>
          <div className="flex-between">
            <div className="flex-col" style={{ gap: 2 }}>
              <h2 className="t-h2">My requests today</h2>
              <span className="t-meta">
                Only your own requests are shown. Pending items can be edited inline or cancelled.
              </span>
            </div>
            <span className="badge badge-locked t-mono tabular-nums">
              {myRequests.length} {myRequests.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {myRequests.length === 0 ? (
            <div
              className="panel-subtle flex-col"
              style={{ alignItems: 'center', textAlign: 'center', padding: '28px 16px' }}
            >
              <span className="t-h3">No requests yet today. Add the first one above.</span>
            </div>
          ) : (
            <div className="flex-col" style={{ gap: 8 }}>
              {myRequests.map((item) => {
                if (editingId === item.id && item.status === 'Pending') {
                  return (
                    <div
                      key={item.id}
                      className="panel-subtle flex-col"
                      style={{ padding: '10px 12px', gap: 8 }}
                    >
                      <div className="flex-between">
                        <div className="flex-row" style={{ flex: 1 }}>
                          <input
                            type="text"
                            aria-label="Edit vehicle number"
                            value={editVehicle}
                            onChange={(e) => {
                              setEditVehicle(normalizeVehicleNumber(e.target.value));
                              setEditError(null);
                            }}
                            className="input t-plate-table"
                            style={{ width: 150, minHeight: 40 }}
                          />
                          <select
                            aria-label="Edit meal"
                            value={editMeal}
                            onChange={(e) => setEditMeal(e.target.value as MealType)}
                            className="select"
                            style={{ width: 145, minHeight: 40 }}
                          >
                            {MEAL_TYPES.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => void handleSaveInlineEdit(item)}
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
                      </div>
                      {editError ? (
                        <span className="t-label" role="alert" style={{ color: 'var(--error)' }}>
                          {editError}
                        </span>
                      ) : null}
                    </div>
                  );
                }

                const isCancelled = item.status === 'Cancelled';
                return (
                  <div
                    key={item.id}
                    className="panel flex-between"
                    style={{ padding: '10px 12px' }}
                  >
                    <div className="flex-row">
                      <span
                        className="t-plate-table"
                        style={
                          isCancelled
                            ? { textDecoration: 'line-through', color: 'var(--status-cancelled)' }
                            : undefined
                        }
                      >
                        {item.vehicle}
                      </span>
                      <MealChip meal={item.meal} />
                      <StatusChip status={item.status} />
                      {item.addendum ? <AddendumChip /> : null}
                      <span className="t-mono t-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {item.timeCreated}
                      </span>
                    </div>

                    {item.status === 'Pending' ? (
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditVehicle(item.vehicle);
                            setEditMeal(item.meal);
                            setEditError(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => void handleCancelPending(item)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Toast message={toastMsg} />

      {/* Optimistic Concurrency Conflict Dialog */}
      <Modal
        open={conflictRequest !== null}
        onClose={() => {
          setConflictRequest(null);
          void loadData();
        }}
        titleId="conflict-modal-title"
        initialFocusRef={conflictReloadBtnRef}
      >
        <div className="alert alert-error">
          <div className="alert-body">
            <AlertCircleIcon />
            <h3 id="conflict-modal-title" className="t-h3" style={{ color: 'var(--error)' }}>
              This request was changed by someone else. Here is the current version.
            </h3>
          </div>
        </div>
        {conflictRequest ? (
          <div className="panel-subtle flex-between">
            <span className="t-plate-table">{conflictRequest.vehicle}</span>
            <MealChip meal={conflictRequest.meal} />
            <StatusChip status={conflictRequest.status} />
          </div>
        ) : null}
        <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
          <button
            ref={conflictReloadBtnRef}
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setConflictRequest(null);
              void loadData();
            }}
          >
            Reload current list
          </button>
        </div>
      </Modal>
    </main>
  );
}
