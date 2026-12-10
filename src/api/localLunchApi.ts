import { ROLE_PIN_HASHES } from '../config/pinConfig.ts';
import { Clock, formatColomboDateTime, getServiceDate, systemClock } from '../domain/clock.ts';
import {
  adjustRequestPure,
  cancelRequestPure,
  createRequestPure,
  DomainError,
  editRequestPure,
  evaluatePinAttemptPure,
  LOCKOUT_DURATION_MS,
  MAX_PIN_ATTEMPTS,
  proceedAllPure,
} from '../domain/rules.ts';
import {
  Adjustment,
  AuditLogEntry,
  BranchSettings,
  DailySnapshot,
  LunchRequest,
  MealType,
  PinLockStatus,
  PinRole,
  Revision,
  Role,
  User,
} from '../domain/types.ts';
import { validateAndNormalizeVehicle } from '../domain/vehicle.ts';
import {
  AdvisorHomeData,
  ApiSyncEvent,
  LoginResult,
  LunchApi,
  ProceedAllResult,
  VehicleCheckResult,
} from './LunchApi.ts';
import { buildSeedStore, PersistedStore } from './seedData.ts';

const STORE_KEY = 'lrm_store_v1';
const LAST_USER_KEY = 'lrm_last_user';
const SESSION_USER_KEY = 'lrm_session_user_id';
const CHANNEL_NAME = 'lrm_sync_v1';

export class LocalLunchApi implements LunchApi {
  private readonly clock: Clock;
  private readonly listeners = new Set<(event: ApiSyncEvent) => void>();
  private channel: BroadcastChannel | null = null;
  private memoryFallbackStore: PersistedStore | null = null;

  constructor(clock: Clock = systemClock) {
    this.clock = clock;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.addEventListener('message', (msg: MessageEvent<ApiSyncEvent>) => {
          if (msg.data) {
            this.notifyListeners(msg.data);
          }
        });
      } catch {
        this.channel = null;
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e: StorageEvent) => {
        if (e.key === STORE_KEY) {
          this.notifyListeners({
            type: 'REQUEST_UPDATED',
            serviceDate: this.getTodayServiceDate(),
            timestamp: this.clock.now().getTime(),
          });
        }
      });
    }
  }

  getNow(): Date {
    return this.clock.now();
  }

  getTodayServiceDate(): string {
    return getServiceDate(this.clock.now());
  }

  private readStore(): PersistedStore {
    const today = this.getTodayServiceDate();
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedStore;
          if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.users)) {
            return parsed;
          }
        }
        const seeded = buildSeedStore(today);
        window.localStorage.setItem(STORE_KEY, JSON.stringify(seeded));
        return seeded;
      } catch {
        // Fall through to memory store
      }
    }
    if (!this.memoryFallbackStore) {
      this.memoryFallbackStore = buildSeedStore(today);
    }
    return this.memoryFallbackStore;
  }

  private writeStore(store: PersistedStore, event?: ApiSyncEvent): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
      } catch {
        this.memoryFallbackStore = store;
      }
    } else {
      this.memoryFallbackStore = store;
    }

    if (event) {
      this.notifyListeners(event);
      try {
        this.channel?.postMessage(event);
      } catch {
        // Ignore broadcast error in restricted context
      }
    }
  }

  private notifyListeners(event: ApiSyncEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  subscribe(listener: (event: ApiSyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async getBranchSettings(): Promise<BranchSettings> {
    return this.readStore().branch;
  }

  async listUsers(): Promise<User[]> {
    return [...this.readStore().users];
  }

  getLastSelectedUserId(): string | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      return window.localStorage.getItem(LAST_USER_KEY);
    } catch {
      return null;
    }
  }

  setLastSelectedUserId(userId: string): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(LAST_USER_KEY, userId);
    } catch {
      // Ignore storage error
    }
  }

  async getSession(): Promise<User | null> {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    try {
      const id = window.sessionStorage.getItem(SESSION_USER_KEY);
      if (!id) return null;
      const user = this.readStore().users.find((u) => u.id === id && u.active);
      return user ?? null;
    } catch {
      return null;
    }
  }

  async logout(): Promise<void> {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.removeItem(SESSION_USER_KEY);
      } catch {
        // Ignore
      }
    }
  }

  private setSessionUser(userId: string): void {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(SESSION_USER_KEY, userId);
      } catch {
        // Ignore
      }
    }
    this.setLastSelectedUserId(userId);
  }

  async getPinLockStatus(userId: string): Promise<PinLockStatus> {
    const store = this.readStore();
    const existing = store.pinLocks[userId] ?? {
      userId,
      failedAttempts: 0,
      lockedUntilMs: null,
    };
    if (existing.lockedUntilMs !== null && this.clock.now().getTime() >= existing.lockedUntilMs) {
      return { userId, failedAttempts: 0, lockedUntilMs: null };
    }
    return existing;
  }

  async login(input: { userId: string; pin?: string }): Promise<LoginResult> {
    const store = this.readStore();
    const user = store.users.find((u) => u.id === input.userId);
    if (!user) {
      return {
        ok: false,
        lockStatus: { userId: input.userId, failedAttempts: 0, lockedUntilMs: null },
        attemptsRemaining: 0,
        errorMessage: 'Selected user was not found.',
      };
    }

    const currentLock = store.pinLocks[user.id] ?? {
      userId: user.id,
      failedAttempts: 0,
      lockedUntilMs: null,
    };

    const expectedHash = user.pinRequired ? ROLE_PIN_HASHES[user.role as PinRole] : '';
    const result = evaluatePinAttemptPure({
      user,
      pin: input.pin ?? '',
      expectedHash,
      lockStatus: currentLock,
      nowMs: this.clock.now().getTime(),
    });

    store.pinLocks[user.id] = result.lockStatus;
    this.writeStore(store);

    if (result.ok) {
      this.setSessionUser(user.id);
      return {
        ok: true,
        user,
        lockStatus: result.lockStatus,
        attemptsRemaining: MAX_PIN_ATTEMPTS,
      };
    }

    return {
      ok: false,
      lockStatus: result.lockStatus,
      attemptsRemaining: result.attemptsRemaining,
      errorMessage: result.errorMessage,
    };
  }

  async resetPinLockForDemo(userId: string): Promise<PinLockStatus> {
    const store = this.readStore();
    const clean: PinLockStatus = { userId, failedAttempts: 0, lockedUntilMs: null };
    store.pinLocks[userId] = clean;
    this.writeStore(store);
    return clean;
  }

  async triggerPinLockForDemo(userId: string): Promise<PinLockStatus> {
    const store = this.readStore();
    const locked: PinLockStatus = {
      userId,
      failedAttempts: MAX_PIN_ATTEMPTS,
      lockedUntilMs: this.clock.now().getTime() + LOCKOUT_DURATION_MS,
    };
    store.pinLocks[userId] = locked;
    this.writeStore(store);
    return locked;
  }

  async getAdvisorHomeData(serviceDate: string, advisorId: string): Promise<AdvisorHomeData> {
    const store = this.readStore();
    const dateRequests = store.requests.filter((r) => r.serviceDate === serviceDate);
    const myRequests = dateRequests
      .filter((r) => r.advisorId === advisorId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const branchTotalMeals = dateRequests.filter((r) => r.status !== 'Cancelled').length;
    const hasRevisions = store.revisions.some((rev) => rev.serviceDate === serviceDate);

    return {
      serviceDate,
      branch: store.branch,
      myRequests,
      branchTotalMeals,
      hasRevisions,
    };
  }

  async checkVehicleForAdvisor(
    serviceDate: string,
    rawVehicle: string,
    advisorId: string,
  ): Promise<VehicleCheckResult> {
    const store = this.readStore();
    const check = validateAndNormalizeVehicle(rawVehicle);
    if (!check.ok) {
      return {
        normalizedVehicle: check.vehicle,
        valid: false,
        validationError: check.error,
        activeCountToday: 0,
        limitReached: false,
        myExistingPending: null,
        myExistingProceeded: null,
        hasAnyNonCancelled: false,
      };
    }

    const matching = store.requests.filter(
      (r) =>
        r.serviceDate === serviceDate &&
        r.vehicle === check.vehicle &&
        r.status !== 'Cancelled',
    );
    const activeCountToday = matching.length;
    const myMatching = matching.filter((r) => r.advisorId === advisorId);

    return {
      normalizedVehicle: check.vehicle,
      valid: true,
      activeCountToday,
      limitReached: activeCountToday >= store.branch.maxMealsPerVehicle,
      myExistingPending: myMatching.find((r) => r.status === 'Pending') ?? null,
      myExistingProceeded: myMatching.find((r) => r.status === 'Proceeded') ?? null,
      hasAnyNonCancelled: activeCountToday > 0,
    };
  }

  async listRequests(serviceDate: string): Promise<LunchRequest[]> {
    const store = this.readStore();
    return store.requests
      .filter((r) => r.serviceDate === serviceDate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getDailySnapshot(serviceDate: string): Promise<DailySnapshot> {
    const store = this.readStore();
    const requests = store.requests
      .filter((r) => r.serviceDate === serviceDate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const revisions = store.revisions
      .filter((rev) => rev.serviceDate === serviceDate)
      .sort((a, b) => a.revisionNumber - b.revisionNumber);
    const adjustments = store.adjustments
      .filter((adj) => adj.serviceDate === serviceDate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      serviceDate,
      branch: store.branch,
      requests,
      revisions,
      adjustments,
      hasRevisions: revisions.length > 0,
    };
  }

  async createRequest(input: {
    serviceDate: string;
    rawVehicle: string;
    meal: MealType;
    actorId: string;
  }): Promise<LunchRequest> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId && u.active);
    if (!actor) throw new DomainError('UNAUTHORIZED', 'User session is not active.');

    const hasRevisions = store.revisions.some((rev) => rev.serviceDate === input.serviceDate);
    const created = createRequestPure({
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      branch: store.branch,
      serviceDate: input.serviceDate,
      rawVehicle: input.rawVehicle,
      meal: input.meal,
      actor,
      existingRequests: store.requests,
      hasRevisionsForDate: hasRevisions,
      now: this.clock.now(),
    });

    store.requests.unshift(created);
    this.writeStore(store, {
      type: 'REQUEST_CREATED',
      serviceDate: input.serviceDate,
      addendum: created.addendum,
      vehicle: created.vehicle,
      meal: created.meal,
      timestamp: this.clock.now().getTime(),
    });
    return created;
  }

  async editRequest(input: {
    requestId: string;
    rawVehicle: string;
    meal: MealType;
    expectedVersion: number;
    actorId: string;
  }): Promise<LunchRequest> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId && u.active);
    if (!actor) throw new DomainError('UNAUTHORIZED', 'User session is not active.');

    const idx = store.requests.findIndex((r) => r.id === input.requestId);
    if (idx === -1) throw new DomainError('NOT_FOUND', 'Request not found.');

    const current = store.requests[idx];
    const updated = editRequestPure({
      request: current,
      branch: store.branch,
      rawVehicle: input.rawVehicle,
      meal: input.meal,
      expectedVersion: input.expectedVersion,
      actor,
      allRequestsForDate: store.requests.filter((r) => r.serviceDate === current.serviceDate),
      now: this.clock.now(),
    });

    store.requests[idx] = updated;
    this.writeStore(store, {
      type: 'REQUEST_UPDATED',
      serviceDate: updated.serviceDate,
      vehicle: updated.vehicle,
      meal: updated.meal,
      timestamp: this.clock.now().getTime(),
    });
    return updated;
  }

  async cancelRequest(input: {
    requestId: string;
    expectedVersion: number;
    actorId: string;
  }): Promise<LunchRequest> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId && u.active);
    if (!actor) throw new DomainError('UNAUTHORIZED', 'User session is not active.');

    const idx = store.requests.findIndex((r) => r.id === input.requestId);
    if (idx === -1) throw new DomainError('NOT_FOUND', 'Request not found.');

    const updated = cancelRequestPure({
      request: store.requests[idx],
      expectedVersion: input.expectedVersion,
      actor,
      now: this.clock.now(),
    });

    store.requests[idx] = updated;
    this.writeStore(store, {
      type: 'REQUEST_CANCELLED',
      serviceDate: updated.serviceDate,
      vehicle: updated.vehicle,
      meal: updated.meal,
      timestamp: this.clock.now().getTime(),
    });
    return updated;
  }

  async proceedAll(input: { serviceDate: string; actorId: string }): Promise<ProceedAllResult> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId && u.active);
    if (!actor) throw new DomainError('UNAUTHORIZED', 'User session is not active.');

    const requestsForDate = store.requests.filter((r) => r.serviceDate === input.serviceDate);
    const existingRevisionsForDate = store.revisions.filter(
      (rev) => rev.serviceDate === input.serviceDate,
    );

    const res = proceedAllPure({
      branchId: store.branch.branchId,
      serviceDate: input.serviceDate,
      requestsForDate,
      existingRevisionsForDate,
      actor,
      now: this.clock.now(),
    });

    if (!res.created) {
      return { created: false, message: res.message };
    }

    const updatedById = new Map(res.updatedRequests.map((r) => [r.id, r]));
    store.requests = store.requests.map((r) => updatedById.get(r.id) ?? r);
    store.revisions.push(res.revision);

    this.writeStore(store, {
      type: 'REVISION_CREATED',
      serviceDate: input.serviceDate,
      addendum: res.revision.addendum,
      timestamp: this.clock.now().getTime(),
    });

    return {
      created: true,
      revision: res.revision,
    };
  }

  async adjustRequest(input: {
    requestId: string;
    newMeal: MealType;
    newStatus: 'Proceeded' | 'Cancelled';
    reason: string;
    expectedVersion: number;
    actorId: string;
  }): Promise<{ request: LunchRequest; adjustment: Adjustment }> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId && u.active);
    if (!actor) throw new DomainError('UNAUTHORIZED', 'User session is not active.');

    const idx = store.requests.findIndex((r) => r.id === input.requestId);
    if (idx === -1) throw new DomainError('NOT_FOUND', 'Request not found.');

    const result = adjustRequestPure({
      request: store.requests[idx],
      newMeal: input.newMeal,
      newStatus: input.newStatus,
      reason: input.reason,
      expectedVersion: input.expectedVersion,
      actor,
      now: this.clock.now(),
    });

    store.requests[idx] = result.request;
    store.adjustments.unshift(result.adjustment);

    this.writeStore(store, {
      type: 'ADJUSTMENT_CREATED',
      serviceDate: result.request.serviceDate,
      vehicle: result.request.vehicle,
      meal: result.request.meal,
      timestamp: this.clock.now().getTime(),
    });

    return result;
  }

  async listAuditLogs(): Promise<AuditLogEntry[]> {
    return [...this.readStore().auditLogs];
  }

  async toggleUserActive(userId: string, actorId: string): Promise<User[]> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === actorId);
    const target = store.users.find((u) => u.id === userId);
    if (target) {
      const oldState = target.active ? 'Active' : 'Deactivated';
      target.active = !target.active;
      const newState = target.active ? 'Active' : 'Deactivated';
      store.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        branchId: store.branch.branchId,
        actorName: actor?.name ?? 'Admin',
        action: target.active ? 'Reactivate user' : 'Deactivate user',
        oldValue: `${target.name}: ${oldState}`,
        newValue: `${target.name}: ${newState}`,
        timeDisplay: formatColomboDateTime(this.clock.now()),
      });
      this.writeStore(store, {
        type: 'USERS_UPDATED',
        serviceDate: this.getTodayServiceDate(),
        timestamp: this.clock.now().getTime(),
      });
    }
    return [...store.users];
  }

  async changeUserRole(userId: string, role: Role, actorId: string): Promise<User[]> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === actorId);
    const target = store.users.find((u) => u.id === userId);
    if (target && target.role !== role) {
      const oldRole = target.role;
      target.role = role;
      target.pinRequired = role !== 'Advisor';
      store.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        branchId: store.branch.branchId,
        actorName: actor?.name ?? 'Admin',
        action: 'Change role',
        oldValue: `${target.name}: ${oldRole}`,
        newValue: `${target.name}: ${role}`,
        timeDisplay: formatColomboDateTime(this.clock.now()),
      });
      this.writeStore(store, {
        type: 'USERS_UPDATED',
        serviceDate: this.getTodayServiceDate(),
        timestamp: this.clock.now().getTime(),
      });
    }
    return [...store.users];
  }

  async addUser(input: { name: string; role: Role; actorId: string }): Promise<User[]> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId);
    const trimmed = input.name.trim();
    if (!trimmed) throw new DomainError('INVALID_NAME', 'User name is required.');
    const newUser: User = {
      id: `u-${Date.now()}`,
      branchId: store.branch.branchId,
      name: trimmed,
      role: input.role,
      pinRequired: input.role !== 'Advisor',
      active: true,
    };
    store.users.push(newUser);
    store.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      branchId: store.branch.branchId,
      actorName: actor?.name ?? 'Admin',
      action: 'Add user',
      oldValue: '—',
      newValue: `${newUser.name} (${newUser.role})`,
      timeDisplay: formatColomboDateTime(this.clock.now()),
    });
    this.writeStore(store, {
      type: 'USERS_UPDATED',
      serviceDate: this.getTodayServiceDate(),
      timestamp: this.clock.now().getTime(),
    });
    return [...store.users];
  }

  async updateBranchSettings(input: {
    maxMealsPerVehicle: number;
    financeReportTime: string;
    actorId: string;
  }): Promise<BranchSettings> {
    const store = this.readStore();
    const actor = store.users.find((u) => u.id === input.actorId);
    const oldVal = `Max: ${store.branch.maxMealsPerVehicle}, Cutoff: ${store.branch.financeReportTime}`;
    store.branch = {
      ...store.branch,
      maxMealsPerVehicle: Math.max(1, Math.min(10, Math.round(input.maxMealsPerVehicle))),
      financeReportTime: input.financeReportTime,
    };
    const newVal = `Max: ${store.branch.maxMealsPerVehicle}, Cutoff: ${store.branch.financeReportTime}`;
    store.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      branchId: store.branch.branchId,
      actorName: actor?.name ?? 'Admin',
      action: 'Update setting',
      oldValue: oldVal,
      newValue: newVal,
      timeDisplay: formatColomboDateTime(this.clock.now()),
    });
    this.writeStore(store, {
      type: 'SETTINGS_UPDATED',
      serviceDate: this.getTodayServiceDate(),
      timestamp: this.clock.now().getTime(),
    });
    return store.branch;
  }
}

export const lunchApi: LunchApi = new LocalLunchApi();
