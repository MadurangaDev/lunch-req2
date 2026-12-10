import {
  Adjustment,
  AuditLogEntry,
  BranchSettings,
  DailySnapshot,
  LunchRequest,
  MealType,
  PinLockStatus,
  Revision,
  Role,
  User,
} from '../domain/types.ts';

export type ApiSyncEventType =
  | 'REQUEST_CREATED'
  | 'REQUEST_UPDATED'
  | 'REQUEST_CANCELLED'
  | 'REVISION_CREATED'
  | 'ADJUSTMENT_CREATED'
  | 'SETTINGS_UPDATED'
  | 'USERS_UPDATED';

export interface ApiSyncEvent {
  type: ApiSyncEventType;
  serviceDate: string;
  addendum?: boolean;
  vehicle?: string;
  meal?: MealType;
  timestamp: number;
}

export interface LoginResult {
  ok: boolean;
  user?: User;
  lockStatus: PinLockStatus;
  attemptsRemaining: number;
  errorMessage?: string;
}

export interface AdvisorHomeData {
  serviceDate: string;
  branch: BranchSettings;
  myRequests: LunchRequest[];
  branchTotalMeals: number;
  hasRevisions: boolean;
}

export interface VehicleCheckResult {
  normalizedVehicle: string;
  valid: boolean;
  validationError?: string;
  activeCountToday: number;
  limitReached: boolean;
  myExistingPending: LunchRequest | null;
  myExistingProceeded: LunchRequest | null;
  hasAnyNonCancelled: boolean;
}

export interface ProceedAllResult {
  created: boolean;
  revision?: Revision;
  message?: string;
}

export interface LunchApi {
  getTodayServiceDate(): string;
  getNow(): Date;
  getBranchSettings(): Promise<BranchSettings>;
  listUsers(): Promise<User[]>;
  getLastSelectedUserId(): string | null;
  setLastSelectedUserId(userId: string): void;
  getSession(): Promise<User | null>;
  logout(): Promise<void>;
  getPinLockStatus(userId: string): Promise<PinLockStatus>;
  login(input: { userId: string; pin?: string }): Promise<LoginResult>;
  // Test/preview helper for Sign In demo controls
  resetPinLockForDemo(userId: string): Promise<PinLockStatus>;
  triggerPinLockForDemo(userId: string): Promise<PinLockStatus>;

  getAdvisorHomeData(serviceDate: string, advisorId: string): Promise<AdvisorHomeData>;
  checkVehicleForAdvisor(
    serviceDate: string,
    rawVehicle: string,
    advisorId: string,
  ): Promise<VehicleCheckResult>;

  listRequests(serviceDate: string): Promise<LunchRequest[]>;
  getDailySnapshot(serviceDate: string): Promise<DailySnapshot>;

  createRequest(input: {
    serviceDate: string;
    rawVehicle: string;
    meal: MealType;
    actorId: string;
  }): Promise<LunchRequest>;

  editRequest(input: {
    requestId: string;
    rawVehicle: string;
    meal: MealType;
    expectedVersion: number;
    actorId: string;
  }): Promise<LunchRequest>;

  cancelRequest(input: {
    requestId: string;
    expectedVersion: number;
    actorId: string;
  }): Promise<LunchRequest>;

  proceedAll(input: { serviceDate: string; actorId: string }): Promise<ProceedAllResult>;

  adjustRequest(input: {
    requestId: string;
    newMeal: MealType;
    newStatus: 'Proceeded' | 'Cancelled';
    reason: string;
    expectedVersion: number;
    actorId: string;
  }): Promise<{ request: LunchRequest; adjustment: Adjustment }>;

  // Stage 2 Admin Preview APIs
  listAuditLogs(): Promise<AuditLogEntry[]>;
  toggleUserActive(userId: string, actorId: string): Promise<User[]>;
  changeUserRole(userId: string, role: Role, actorId: string): Promise<User[]>;
  addUser(input: { name: string; role: Role; actorId: string }): Promise<User[]>;
  updateBranchSettings(
    input: { maxMealsPerVehicle: number; financeReportTime: string; actorId: string },
  ): Promise<BranchSettings>;

  subscribe(listener: (event: ApiSyncEvent) => void): () => void;
}
