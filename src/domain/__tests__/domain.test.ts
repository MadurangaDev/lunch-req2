import assert from 'node:assert/strict';
import test from 'node:test';
import { ROLE_PIN_HASHES } from '../../config/pinConfig.ts';
import { getServiceDate, isBeforeCutoffTime, shiftServiceDate } from '../clock.ts';
import { hashRolePin, verifyRolePinHash } from '../pinHash.ts';
import {
  adjustRequestPure,
  cancelRequestPure,
  ConflictError,
  countActiveVehicleMeals,
  createRequestPure,
  DomainError,
  editRequestPure,
  evaluatePinAttemptPure,
  LOCKOUT_DURATION_MS,
  MAX_PIN_ATTEMPTS,
  proceedAllPure,
} from '../rules.ts';
import { BranchSettings, LunchRequest, User } from '../types.ts';
import { normalizeVehicleNumber, validateAndNormalizeVehicle } from '../vehicle.ts';

const BRANCH: BranchSettings = {
  branchId: 'branch-colombo',
  branchName: 'Colombo Service Centre',
  maxMealsPerVehicle: 4,
  financeReportTime: '15:30',
};

const KASUN: User = {
  id: 'u-kasun',
  branchId: BRANCH.branchId,
  name: 'Kasun Perera',
  role: 'Advisor',
  pinRequired: false,
  active: true,
};

const DILANI: User = {
  id: 'u-dilani',
  branchId: BRANCH.branchId,
  name: 'Dilani Jayawardena',
  role: 'Advisor',
  pinRequired: false,
  active: true,
};

const NIMALI: User = {
  id: 'u-nimali',
  branchId: BRANCH.branchId,
  name: 'Nimali Fernando',
  role: 'CR Officer',
  pinRequired: true,
  active: true,
};

const ROHAN: User = {
  id: 'u-rohan',
  branchId: BRANCH.branchId,
  name: 'Rohan Silva',
  role: 'Finance',
  pinRequired: true,
  active: true,
};

const NOW = new Date('2026-12-09T06:00:00.000Z'); // 11:30 Asia/Colombo
const SERVICE_DATE = getServiceDate(NOW);

test('vehicle normalization & Sri Lankan plate validation', () => {
  assert.equal(normalizeVehicleNumber('cab 1234'), 'CAB-1234');
  assert.equal(validateAndNormalizeVehicle('cab 1234').ok, true);

  assert.equal(normalizeVehicleNumber('a121234'), 'A12-1234');
  assert.equal(validateAndNormalizeVehicle('a121234').ok, true);

  assert.equal(normalizeVehicleNumber('561234'), '56-1234');
  assert.equal(validateAndNormalizeVehicle('561234').ok, true);

  assert.equal(normalizeVehicleNumber('yuha0001'), 'YUHA-0001');
  assert.equal(validateAndNormalizeVehicle('yuha0001').ok, true);

  assert.equal(normalizeVehicleNumber('g0001'), 'G-0001');
  assert.equal(validateAndNormalizeVehicle('g0001').ok, true);

  assert.equal(validateAndNormalizeVehicle('guwan 0001').ok, true);
  assert.equal(validateAndNormalizeVehicle('000-0001').ok, true);

  assert.equal(validateAndNormalizeVehicle('ab-123').ok, false);
  assert.equal(validateAndNormalizeVehicle('').ok, false);
  assert.equal(validateAndNormalizeVehicle('ABCDEF-1234').ok, false);
});

test('Asia/Colombo clock and cutoff checks', () => {
  assert.equal(SERVICE_DATE, '2026-12-09');
  assert.equal(shiftServiceDate('2026-12-09', -1), '2026-12-08');
  assert.equal(isBeforeCutoffTime(NOW, '15:30'), true);
  const afterCutoff = new Date('2026-12-09T10:01:00.000Z'); // 15:31 Asia/Colombo
  assert.equal(isBeforeCutoffTime(afterCutoff, '15:30'), false);
});

test('max 4 non-cancelled meals per vehicle per date', () => {
  const requests: LunchRequest[] = [];
  for (let i = 0; i < 4; i++) {
    const req = createRequestPure({
      id: `r-${i}`,
      branch: BRANCH,
      serviceDate: SERVICE_DATE,
      rawVehicle: 'cab 1234',
      meal: 'Chicken',
      actor: KASUN,
      existingRequests: requests,
      hasRevisionsForDate: false,
      now: NOW,
    });
    requests.push(req);
  }
  assert.equal(countActiveVehicleMeals(requests, 'CAB-1234', SERVICE_DATE), 4);

  assert.throws(
    () =>
      createRequestPure({
        id: 'r-5',
        branch: BRANCH,
        serviceDate: SERVICE_DATE,
        rawVehicle: 'CAB-1234',
        meal: 'Fish',
        actor: KASUN,
        existingRequests: requests,
        hasRevisionsForDate: false,
        now: NOW,
      }),
    (err: unknown) => err instanceof DomainError && err.code === 'LIMIT_REACHED',
  );

  // Cancelling one frees up a slot
  requests[0] = cancelRequestPure({
    request: requests[0],
    expectedVersion: requests[0].version,
    actor: KASUN,
    now: NOW,
  });
  assert.equal(countActiveVehicleMeals(requests, 'CAB-1234', SERVICE_DATE), 3);

  const fifth = createRequestPure({
    id: 'r-5-ok',
    branch: BRANCH,
    serviceDate: SERVICE_DATE,
    rawVehicle: 'CAB-1234',
    meal: 'Fish',
    actor: KASUN,
    existingRequests: requests,
    hasRevisionsForDate: false,
    now: NOW,
  });
  assert.equal(fifth.vehicle, 'CAB-1234');
});

test('permissions, optimistic concurrency, atomic proceedAll, addendum, and immutable revisions', () => {
  const r1 = createRequestPure({
    id: 'r1',
    branch: BRANCH,
    serviceDate: SERVICE_DATE,
    rawVehicle: 'KA 5678',
    meal: 'Chicken',
    actor: KASUN,
    existingRequests: [],
    hasRevisionsForDate: false,
    now: NOW,
  });
  assert.equal(r1.addendum, false);

  // Another advisor cannot edit Kasun's request
  assert.throws(
    () =>
      editRequestPure({
        request: r1,
        branch: BRANCH,
        rawVehicle: 'KA-5678',
        meal: 'Fish',
        expectedVersion: 1,
        actor: DILANI,
        allRequestsForDate: [r1],
        now: NOW,
      }),
    (err: unknown) => err instanceof DomainError && err.code === 'FORBIDDEN',
  );

  // Finance is read-only
  assert.throws(
    () =>
      cancelRequestPure({
        request: r1,
        expectedVersion: 1,
        actor: ROHAN,
        now: NOW,
      }),
    (err: unknown) => err instanceof DomainError && err.code === 'FORBIDDEN',
  );

  // Edit increments version; stale edit throws ConflictError
  const r1v2 = editRequestPure({
    request: r1,
    branch: BRANCH,
    rawVehicle: 'KA-5678',
    meal: 'Vegetable',
    expectedVersion: 1,
    actor: KASUN,
    allRequestsForDate: [r1],
    now: NOW,
  });
  assert.equal(r1v2.version, 2);

  assert.throws(
    () =>
      editRequestPure({
        request: r1v2,
        branch: BRANCH,
        rawVehicle: 'KA-5678',
        meal: 'Fish',
        expectedVersion: 1,
        actor: NIMALI,
        allRequestsForDate: [r1v2],
        now: NOW,
      }),
    (err: unknown) => err instanceof ConflictError && err.currentRequest.version === 2,
  );

  // Proceed all atomically
  const p1 = proceedAllPure({
    branchId: BRANCH.branchId,
    serviceDate: SERVICE_DATE,
    requestsForDate: [r1v2],
    existingRevisionsForDate: [],
    actor: NIMALI,
    now: NOW,
  });
  assert.equal(p1.created, true);
  if (!p1.created) throw new Error('expected revision');
  assert.equal(p1.revision.revisionNumber, 1);
  assert.equal(p1.revision.items[0].meal, 'Vegetable');
  const proceededR1 = p1.updatedRequests[0];
  assert.equal(proceededR1.status, 'Proceeded');

  // Calling proceedAll again with nothing pending creates no revision
  const pEmpty = proceedAllPure({
    branchId: BRANCH.branchId,
    serviceDate: SERVICE_DATE,
    requestsForDate: [proceededR1],
    existingRevisionsForDate: [p1.revision],
    actor: NIMALI,
    now: NOW,
  });
  assert.equal(pEmpty.created, false);

  // New request after revision is flagged Addendum
  const r2 = createRequestPure({
    id: 'r2',
    branch: BRANCH,
    serviceDate: SERVICE_DATE,
    rawVehicle: 'YUHA0001',
    meal: 'Fish',
    actor: DILANI,
    existingRequests: [proceededR1],
    hasRevisionsForDate: true,
    now: NOW,
  });
  assert.equal(r2.addendum, true);
  assert.equal(r2.status, 'Pending');

  // Adjustment requires >= 5 chars and preserves Revision 1 original snapshot
  assert.throws(
    () =>
      adjustRequestPure({
        request: proceededR1,
        newMeal: 'Fish',
        newStatus: 'Proceeded',
        reason: 'abc',
        expectedVersion: proceededR1.version,
        actor: NIMALI,
        now: NOW,
      }),
    (err: unknown) => err instanceof DomainError && err.code === 'REASON_TOO_SHORT',
  );

  const adj = adjustRequestPure({
    request: proceededR1,
    newMeal: 'Fish',
    newStatus: 'Proceeded',
    reason: 'Customer switched meal at desk',
    expectedVersion: proceededR1.version,
    actor: NIMALI,
    now: NOW,
  });
  assert.equal(adj.request.meal, 'Fish');
  assert.equal(adj.adjustment.oldMeal, 'Vegetable');
  assert.equal(adj.adjustment.newMeal, 'Fish');
  // Revision 1 snapshot remains unchanged!
  assert.equal(p1.revision.items[0].meal, 'Vegetable');
});

test('PIN hash verification and 5-attempt 15-minute lockout', () => {
  assert.equal(verifyRolePinHash('CR Officer', '1234', ROLE_PIN_HASHES['CR Officer']), true);
  assert.equal(verifyRolePinHash('Finance', '2468', ROLE_PIN_HASHES.Finance), true);
  assert.equal(verifyRolePinHash('Admin', '9012', ROLE_PIN_HASHES.Admin), true);
  assert.notEqual(hashRolePin('CR Officer', '1234'), '1234');

  let lock = { userId: NIMALI.id, failedAttempts: 0, lockedUntilMs: null as number | null };
  const t0 = 1_700_000_000_000;

  for (let i = 1; i <= MAX_PIN_ATTEMPTS; i++) {
    const res = evaluatePinAttemptPure({
      user: NIMALI,
      pin: '0000',
      expectedHash: ROLE_PIN_HASHES['CR Officer'],
      lockStatus: lock,
      nowMs: t0 + i * 1000,
    });
    assert.equal(res.ok, false);
    lock = res.lockStatus;
    if (i < MAX_PIN_ATTEMPTS) {
      assert.equal(lock.lockedUntilMs, null);
    } else {
      assert.ok(lock.lockedUntilMs !== null);
    }
  }

  // Even entering the RIGHT PIN while locked must be rejected!
  const whileLocked = evaluatePinAttemptPure({
    user: NIMALI,
    pin: '1234',
    expectedHash: ROLE_PIN_HASHES['CR Officer'],
    lockStatus: lock,
    nowMs: t0 + 60_000,
  });
  assert.equal(whileLocked.ok, false);

  // After 15 minutes, correct PIN succeeds
  const afterLockout = evaluatePinAttemptPure({
    user: NIMALI,
    pin: '1234',
    expectedHash: ROLE_PIN_HASHES['CR Officer'],
    lockStatus: lock,
    nowMs: (lock.lockedUntilMs ?? 0) + 1000,
  });
  assert.equal(afterLockout.ok, true);
  assert.equal(LOCKOUT_DURATION_MS, 15 * 60 * 1000);
});
