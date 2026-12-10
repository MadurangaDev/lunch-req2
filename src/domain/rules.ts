import { formatColomboTime } from './clock.ts';
import { verifyRolePinHash } from './pinHash.ts';
import {
  Adjustment,
  AdvisorMatrixRow,
  BranchSettings,
  HistoryEntry,
  LunchRequest,
  MealCounts,
  MealType,
  MEAL_TYPES,
  PinLockStatus,
  PinRole,
  Revision,
  RevisionItemSnapshot,
  User,
} from './types.ts';
import { validateAndNormalizeVehicle } from './vehicle.ts';

export const MAX_PIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export class DomainError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class ConflictError extends DomainError {
  readonly currentRequest: LunchRequest;
  constructor(currentRequest: LunchRequest) {
    super('CONFLICT', 'This request was changed by someone else. Here is the current version.');
    this.currentRequest = currentRequest;
  }
}

export function isValidMeal(meal: string): meal is MealType {
  return (MEAL_TYPES as readonly string[]).includes(meal);
}

export function countActiveVehicleMeals(
  requests: readonly LunchRequest[],
  vehicle: string,
  serviceDate: string,
  excludeRequestId?: string,
): number {
  return requests.filter(
    (r) =>
      r.serviceDate === serviceDate &&
      r.vehicle === vehicle &&
      r.status !== 'Cancelled' &&
      r.id !== excludeRequestId,
  ).length;
}

export function getRepeatCountsByVehicle(
  requests: readonly LunchRequest[],
  serviceDate: string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of requests) {
    if (r.serviceDate === serviceDate && r.status !== 'Cancelled') {
      counts[r.vehicle] = (counts[r.vehicle] ?? 0) + 1;
    }
  }
  return counts;
}

export function computeMealCounts(items: readonly { meal: MealType; status?: string }[]): MealCounts {
  let chicken = 0;
  let vegetable = 0;
  let fish = 0;
  for (const item of items) {
    if (item.status === 'Cancelled') continue;
    if (item.meal === 'Chicken') chicken += 1;
    else if (item.meal === 'Vegetable') vegetable += 1;
    else if (item.meal === 'Fish') fish += 1;
  }
  return { chicken, vegetable, fish, total: chicken + vegetable + fish };
}

export function computeAdvisorMatrix(
  requests: readonly LunchRequest[],
  advisors: readonly User[],
): AdvisorMatrixRow[] {
  const active = requests.filter((r) => r.status !== 'Cancelled');
  return advisors.map((adv) => {
    const rows = active.filter((r) => r.advisorId === adv.id);
    const counts = computeMealCounts(rows);
    return {
      advisorId: adv.id,
      advisorName: adv.name,
      chicken: counts.chicken,
      vegetable: counts.vegetable,
      fish: counts.fish,
      total: counts.total,
    };
  });
}

function makeHistoryId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createRequestPure(params: {
  id: string;
  branch: BranchSettings;
  serviceDate: string;
  rawVehicle: string;
  meal: MealType;
  actor: User;
  existingRequests: readonly LunchRequest[];
  hasRevisionsForDate: boolean;
  now: Date;
}): LunchRequest {
  const { id, branch, serviceDate, rawVehicle, meal, actor, existingRequests, hasRevisionsForDate, now } = params;

  if (actor.role !== 'Advisor' && actor.role !== 'CR Officer') {
    throw new DomainError('FORBIDDEN', 'Only Service Advisors or CR Officers can create lunch requests.');
  }
  if (!isValidMeal(meal)) {
    throw new DomainError('INVALID_MEAL', 'Meal must be Chicken, Vegetable, or Fish.');
  }

  const plateCheck = validateAndNormalizeVehicle(rawVehicle);
  if (!plateCheck.ok) {
    throw new DomainError('INVALID_VEHICLE', plateCheck.error);
  }

  const activeCount = countActiveVehicleMeals(existingRequests, plateCheck.vehicle, serviceDate);
  if (activeCount >= branch.maxMealsPerVehicle) {
    throw new DomainError(
      'LIMIT_REACHED',
      `${plateCheck.vehicle} has reached the limit of ${branch.maxMealsPerVehicle} meals today.`,
    );
  }

  const timeDisplay = formatColomboTime(now);
  const timestamp = now.toISOString();
  const isAddendum = hasRevisionsForDate;

  const historyEntry: HistoryEntry = {
    id: makeHistoryId('hist'),
    event: isAddendum ? 'Created (Addendum)' : 'Created',
    detail: `${meal} (Pending)`,
    newValues: {
      vehicle: plateCheck.vehicle,
      meal,
      status: 'Pending',
      addendum: isAddendum,
    },
    actorId: actor.id,
    actorName: actor.name,
    timestamp,
    timeDisplay,
  };

  return {
    id,
    branchId: branch.branchId,
    serviceDate,
    vehicle: plateCheck.vehicle,
    advisorId: actor.id,
    advisorName: actor.name,
    meal,
    status: 'Pending',
    revisionId: null,
    revisionNumber: null,
    addendum: isAddendum,
    version: 1,
    createdAt: timestamp,
    timeCreated: timeDisplay,
    proceededAt: null,
    history: [historyEntry],
  };
}

export function editRequestPure(params: {
  request: LunchRequest;
  branch: BranchSettings;
  rawVehicle: string;
  meal: MealType;
  expectedVersion: number;
  actor: User;
  allRequestsForDate: readonly LunchRequest[];
  now: Date;
}): LunchRequest {
  const { request, branch, rawVehicle, meal, expectedVersion, actor, allRequestsForDate, now } = params;

  if (actor.role === 'Finance' || actor.role === 'Admin') {
    throw new DomainError('FORBIDDEN', 'Read-only role cannot edit lunch requests.');
  }
  if (actor.role === 'Advisor' && request.advisorId !== actor.id) {
    throw new DomainError('FORBIDDEN', 'Advisors can only edit their own requests.');
  }
  if (request.version !== expectedVersion) {
    throw new ConflictError(request);
  }
  if (request.status !== 'Pending') {
    throw new DomainError('INVALID_STATE', 'Only Pending requests can be edited directly.');
  }
  if (!isValidMeal(meal)) {
    throw new DomainError('INVALID_MEAL', 'Meal must be Chicken, Vegetable, or Fish.');
  }

  const plateCheck = validateAndNormalizeVehicle(rawVehicle);
  if (!plateCheck.ok) {
    throw new DomainError('INVALID_VEHICLE', plateCheck.error);
  }

  const otherCount = countActiveVehicleMeals(
    allRequestsForDate,
    plateCheck.vehicle,
    request.serviceDate,
    request.id,
  );
  if (otherCount >= branch.maxMealsPerVehicle) {
    throw new DomainError(
      'LIMIT_REACHED',
      `${plateCheck.vehicle} has reached the limit of ${branch.maxMealsPerVehicle} meals today.`,
    );
  }

  const timeDisplay = formatColomboTime(now);
  const historyEntry: HistoryEntry = {
    id: makeHistoryId('hist'),
    event: 'Edited',
    detail: `${request.vehicle} (${request.meal}) → ${plateCheck.vehicle} (${meal})`,
    oldValues: { vehicle: request.vehicle, meal: request.meal },
    newValues: { vehicle: plateCheck.vehicle, meal },
    actorId: actor.id,
    actorName: actor.name,
    timestamp: now.toISOString(),
    timeDisplay,
  };

  return {
    ...request,
    vehicle: plateCheck.vehicle,
    meal,
    version: request.version + 1,
    history: [...request.history, historyEntry],
  };
}

export function cancelRequestPure(params: {
  request: LunchRequest;
  expectedVersion: number;
  actor: User;
  now: Date;
}): LunchRequest {
  const { request, expectedVersion, actor, now } = params;

  if (actor.role === 'Finance' || actor.role === 'Admin') {
    throw new DomainError('FORBIDDEN', 'Read-only role cannot cancel lunch requests.');
  }
  if (actor.role === 'Advisor' && request.advisorId !== actor.id) {
    throw new DomainError('FORBIDDEN', 'Advisors can only cancel their own requests.');
  }
  if (request.version !== expectedVersion) {
    throw new ConflictError(request);
  }
  if (request.status !== 'Pending') {
    throw new DomainError('INVALID_STATE', 'Only Pending requests can be cancelled here.');
  }

  const timeDisplay = formatColomboTime(now);
  const historyEntry: HistoryEntry = {
    id: makeHistoryId('hist'),
    event: 'Cancelled',
    detail: 'Pending → Cancelled',
    oldValues: { status: 'Pending' },
    newValues: { status: 'Cancelled' },
    actorId: actor.id,
    actorName: actor.name,
    timestamp: now.toISOString(),
    timeDisplay,
  };

  return {
    ...request,
    status: 'Cancelled',
    version: request.version + 1,
    history: [...request.history, historyEntry],
  };
}

export type ProceedAllPureResult =
  | { created: false; message: string }
  | {
      created: true;
      revision: Revision;
      updatedRequests: LunchRequest[];
    };

export function proceedAllPure(params: {
  branchId: string;
  serviceDate: string;
  requestsForDate: readonly LunchRequest[];
  existingRevisionsForDate: readonly Revision[];
  actor: User;
  now: Date;
}): ProceedAllPureResult {
  const { branchId, serviceDate, requestsForDate, existingRevisionsForDate, actor, now } = params;

  if (actor.role !== 'CR Officer') {
    throw new DomainError('FORBIDDEN', 'Only CR Officers can mark requests as proceeded.');
  }

  const pending = requestsForDate.filter((r) => r.status === 'Pending');
  if (pending.length === 0) {
    return { created: false, message: 'Nothing pending – no revision created.' };
  }

  const nextNum =
    existingRevisionsForDate.reduce((max, r) => Math.max(max, r.revisionNumber), 0) + 1;
  const revId = `rev-${serviceDate}-${nextNum}`;
  const label = `Rev ${nextNum}`;
  const timeDisplay = formatColomboTime(now);
  const timestamp = now.toISOString();
  const isAddendumBatch = nextNum > 1;

  const snapshotItems: RevisionItemSnapshot[] = pending.map((r) => ({
    requestId: r.id,
    vehicle: r.vehicle,
    advisorId: r.advisorId,
    advisorName: r.advisorName,
    meal: r.meal,
    timeCreated: r.timeCreated,
    proceededAt: timeDisplay,
  }));

  const revision: Revision = {
    id: revId,
    branchId,
    serviceDate,
    revisionNumber: nextNum,
    label,
    addendum: isAddendumBatch,
    officerId: actor.id,
    officerName: actor.name,
    createdAt: timestamp,
    timeDisplay,
    items: Object.freeze(snapshotItems.map((item) => Object.freeze({ ...item }))),
  };

  const pendingIds = new Set(pending.map((p) => p.id));
  const updatedRequests = requestsForDate.map((r) => {
    if (!pendingIds.has(r.id)) return r;
    const historyEntry: HistoryEntry = {
      id: makeHistoryId('hist'),
      event: 'Proceeded',
      detail: `Assigned to ${label}`,
      oldValues: { status: 'Pending', revision: null },
      newValues: { status: 'Proceeded', revision: label },
      actorId: actor.id,
      actorName: actor.name,
      timestamp,
      timeDisplay,
    };
    return {
      ...r,
      status: 'Proceeded' as const,
      revisionId: revId,
      revisionNumber: nextNum,
      proceededAt: timeDisplay,
      version: r.version + 1,
      history: [...r.history, historyEntry],
    };
  });

  return {
    created: true,
    revision,
    updatedRequests,
  };
}

export function adjustRequestPure(params: {
  request: LunchRequest;
  newMeal: MealType;
  newStatus: 'Proceeded' | 'Cancelled';
  reason: string;
  expectedVersion: number;
  actor: User;
  now: Date;
}): { request: LunchRequest; adjustment: Adjustment } {
  const { request, newMeal, newStatus, reason, expectedVersion, actor, now } = params;

  if (actor.role !== 'CR Officer') {
    throw new DomainError('FORBIDDEN', 'Only CR Officers can adjust proceeded requests.');
  }
  if (request.version !== expectedVersion) {
    throw new ConflictError(request);
  }
  if (request.status !== 'Proceeded') {
    throw new DomainError('INVALID_STATE', 'Only Proceeded requests can be adjusted.');
  }
  if (!isValidMeal(newMeal)) {
    throw new DomainError('INVALID_MEAL', 'Meal must be Chicken, Vegetable, or Fish.');
  }
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 5) {
    throw new DomainError(
      'REASON_TOO_SHORT',
      'Please enter at least 5 characters explaining this adjustment.',
    );
  }
  if (newMeal === request.meal && newStatus === request.status) {
    throw new DomainError('NO_CHANGE', 'Select a different meal or cancel status to record an adjustment.');
  }

  const timeDisplay = formatColomboTime(now);
  const timestamp = now.toISOString();
  const oldVal = `${request.meal} · ${request.status}`;
  const newVal = `${newMeal} · ${newStatus}`;

  const adjustment: Adjustment = {
    id: makeHistoryId('adj'),
    branchId: request.branchId,
    serviceDate: request.serviceDate,
    requestId: request.id,
    vehicle: request.vehicle,
    oldMeal: request.meal,
    oldStatus: request.status,
    newMeal,
    newStatus,
    reason: trimmedReason,
    officerId: actor.id,
    officerName: actor.name,
    createdAt: timestamp,
    timeDisplay,
  };

  const historyEntry: HistoryEntry = {
    id: makeHistoryId('hist'),
    event: 'Adjusted',
    detail: `${oldVal} → ${newVal} (${trimmedReason})`,
    oldValues: { meal: request.meal, status: request.status },
    newValues: { meal: newMeal, status: newStatus },
    actorId: actor.id,
    actorName: actor.name,
    timestamp,
    timeDisplay,
  };

  return {
    request: {
      ...request,
      meal: newMeal,
      status: newStatus,
      version: request.version + 1,
      history: [...request.history, historyEntry],
    },
    adjustment,
  };
}

export function evaluatePinAttemptPure(params: {
  user: User;
  pin: string;
  expectedHash: string;
  lockStatus: PinLockStatus;
  nowMs: number;
}): {
  ok: boolean;
  lockStatus: PinLockStatus;
  attemptsRemaining: number;
  errorMessage?: string;
} {
  const { user, pin, expectedHash, lockStatus, nowMs } = params;

  if (!user.active) {
    return {
      ok: false,
      lockStatus,
      attemptsRemaining: 0,
      errorMessage: 'This account is deactivated.',
    };
  }

  if (lockStatus.lockedUntilMs !== null && nowMs < lockStatus.lockedUntilMs) {
    return {
      ok: false,
      lockStatus,
      attemptsRemaining: 0,
      errorMessage: 'Too many wrong PINs. Account is temporarily locked.',
    };
  }

  // Expired lockout resets counter
  const baseFailures =
    lockStatus.lockedUntilMs !== null && nowMs >= lockStatus.lockedUntilMs
      ? 0
      : lockStatus.failedAttempts;

  if (!user.pinRequired) {
    return {
      ok: true,
      lockStatus: { userId: user.id, failedAttempts: 0, lockedUntilMs: null },
      attemptsRemaining: MAX_PIN_ATTEMPTS,
    };
  }

  const matched = verifyRolePinHash(user.role as PinRole, pin, expectedHash);
  if (matched) {
    return {
      ok: true,
      lockStatus: { userId: user.id, failedAttempts: 0, lockedUntilMs: null },
      attemptsRemaining: MAX_PIN_ATTEMPTS,
    };
  }

  const nextFailures = baseFailures + 1;
  if (nextFailures >= MAX_PIN_ATTEMPTS) {
    const lockedUntilMs = nowMs + LOCKOUT_DURATION_MS;
    return {
      ok: false,
      lockStatus: {
        userId: user.id,
        failedAttempts: nextFailures,
        lockedUntilMs,
      },
      attemptsRemaining: 0,
      errorMessage: 'Too many wrong PINs. Locked for 15 minutes.',
    };
  }

  const remaining = MAX_PIN_ATTEMPTS - nextFailures;
  return {
    ok: false,
    lockStatus: {
      userId: user.id,
      failedAttempts: nextFailures,
      lockedUntilMs: null,
    },
    attemptsRemaining: remaining,
    errorMessage: `Incorrect PIN. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
  };
}
