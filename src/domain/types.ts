export type Role = 'Advisor' | 'CR Officer' | 'Finance' | 'Admin';

export type PinRole = Exclude<Role, 'Advisor'>;

export type MealType = 'Chicken' | 'Vegetable' | 'Fish';

export const MEAL_TYPES: readonly MealType[] = ['Chicken', 'Vegetable', 'Fish'] as const;

export type RequestStatus = 'Pending' | 'Proceeded' | 'Cancelled';

export interface BranchSettings {
  branchId: string;
  branchName: string;
  maxMealsPerVehicle: number;
  financeReportTime: string; // HH:mm in Asia/Colombo, e.g. '15:30'
}

export interface User {
  id: string;
  branchId: string;
  name: string;
  role: Role;
  pinRequired: boolean;
  active: boolean;
}

export interface HistoryEntry {
  id: string;
  event: 'Created' | 'Created (Addendum)' | 'Edited' | 'Proceeded' | 'Cancelled' | 'Adjusted';
  detail: string;
  oldValues?: Record<string, string | boolean | null>;
  newValues?: Record<string, string | boolean | null>;
  actorId: string;
  actorName: string;
  timestamp: string; // ISO string
  timeDisplay: string; // HH:mm Asia/Colombo
}

export interface LunchRequest {
  id: string;
  branchId: string;
  serviceDate: string; // YYYY-MM-DD Asia/Colombo
  vehicle: string;
  advisorId: string;
  advisorName: string;
  meal: MealType;
  status: RequestStatus;
  revisionId: string | null;
  revisionNumber: number | null;
  addendum: boolean;
  version: number;
  createdAt: string; // ISO string
  timeCreated: string; // HH:mm Asia/Colombo
  proceededAt: string | null; // HH:mm Asia/Colombo
  history: HistoryEntry[];
}

export interface RevisionItemSnapshot {
  requestId: string;
  vehicle: string;
  advisorId: string;
  advisorName: string;
  meal: MealType;
  timeCreated: string;
  proceededAt: string;
}

export interface Revision {
  id: string;
  branchId: string;
  serviceDate: string;
  revisionNumber: number;
  label: string; // e.g. "Rev 1"
  addendum: boolean;
  officerId: string;
  officerName: string;
  createdAt: string;
  timeDisplay: string; // HH:mm Asia/Colombo
  items: readonly RevisionItemSnapshot[];
}

export interface Adjustment {
  id: string;
  branchId: string;
  serviceDate: string;
  requestId: string;
  vehicle: string;
  oldMeal: MealType;
  oldStatus: RequestStatus;
  newMeal: MealType;
  newStatus: RequestStatus;
  reason: string;
  officerId: string;
  officerName: string;
  createdAt: string;
  timeDisplay: string; // HH:mm Asia/Colombo
}

export interface AuditLogEntry {
  id: string;
  branchId: string;
  actorName: string;
  action: string;
  oldValue: string;
  newValue: string;
  timeDisplay: string;
}

export interface PinLockStatus {
  userId: string;
  failedAttempts: number;
  lockedUntilMs: number | null;
}

export interface MealCounts {
  chicken: number;
  vegetable: number;
  fish: number;
  total: number;
}

export interface AdvisorMatrixRow {
  advisorId: string;
  advisorName: string;
  chicken: number;
  vegetable: number;
  fish: number;
  total: number;
}

export interface DailySnapshot {
  serviceDate: string;
  branch: BranchSettings;
  requests: LunchRequest[];
  revisions: Revision[];
  adjustments: Adjustment[];
  hasRevisions: boolean;
}
