import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LunchApi } from '../api/LunchApi.ts';
import { AlertCircleIcon, CheckCircleIcon, InfoCircleIcon } from '../components/Icons.tsx';
import { Modal } from '../components/ModalDrawer.tsx';
import { Toast } from '../components/Toast.tsx';
import { AuditLogEntry, BranchSettings, Role, User } from '../domain/types.ts';

const ROLE_OPTIONS: readonly Role[] = ['Advisor', 'CR Officer', 'Finance', 'Admin'];

type AdminTab = 'users' | 'branch' | 'audit';

export interface AdminSettingsPageProps {
  api: LunchApi;
  currentUser: User;
  today: string;
  onBranchSettingsUpdated?: (branch: BranchSettings) => void;
}

export function AdminSettingsPage({
  api,
  currentUser,
  today,
  onBranchSettingsUpdated,
}: AdminSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [showBackupAlert, setShowBackupAlert] = useState<boolean>(true);
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [maxMeals, setMaxMeals] = useState<number>(4);
  const [cutoffTime, setCutoffTime] = useState<string>('15:30');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Add user modal
  const [showAddUser, setShowAddUser] = useState<boolean>(false);
  const [newUserName, setNewUserName] = useState<string>('');
  const [newUserRole, setNewUserRole] = useState<Role>('Advisor');
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Change role modal
  const [roleTarget, setRoleTarget] = useState<User | null>(null);
  const [nextRole, setNextRole] = useState<Role>('Advisor');

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const loadAll = useCallback(async () => {
    const [u, logs, branch] = await Promise.all([
      api.listUsers(),
      api.listAuditLogs(),
      api.getBranchSettings(),
    ]);
    setUsers(u);
    setAuditLogs(logs);
    setMaxMeals(branch.maxMealsPerVehicle);
    setCutoffTime(branch.financeReportTime);
  }, [api]);

  useEffect(() => {
    void loadAll();
    return api.subscribe(() => {
      void loadAll();
    });
  }, [api, loadAll]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleToggleActive = async (userId: string) => {
    const updated = await api.toggleUserActive(userId, currentUser.id);
    setUsers(updated);
    const logs = await api.listAuditLogs();
    setAuditLogs(logs);
    showToast('User status updated.');
  };

  const handleResetPin = async (user: User) => {
    await api.resetPinLockForDemo(user.id);
    showToast(`PIN lock cleared for ${user.name}.`);
  };

  const handleOpenChangeRole = (user: User) => {
    setRoleTarget(user);
    setNextRole(user.role);
  };

  const handleConfirmChangeRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTarget) return;
    const updated = await api.changeUserRole(roleTarget.id, nextRole, currentUser.id);
    setUsers(updated);
    setAuditLogs(await api.listAuditLogs());
    setRoleTarget(null);
    showToast(`Role updated for ${roleTarget.name}.`);
  };

  const handleAddUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddUserError(null);
    try {
      const updated = await api.addUser({
        name: newUserName,
        role: newUserRole,
        actorId: currentUser.id,
      });
      setUsers(updated);
      setAuditLogs(await api.listAuditLogs());
      setNewUserName('');
      setNewUserRole('Advisor');
      setShowAddUser(false);
      showToast('User added to branch directory.');
    } catch (err) {
      setAddUserError(err instanceof Error ? err.message : 'Unable to add user.');
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.updateBranchSettings({
      maxMealsPerVehicle: maxMeals,
      financeReportTime: cutoffTime,
      actorId: currentUser.id,
    });
    setAuditLogs(await api.listAuditLogs());
    onBranchSettingsUpdated?.(updated);
    showToast('Branch settings saved.');
  };

  return (
    <main className="main-container">
      {/* Page Header + Stage 2 "Coming Later" Badge */}
      <div className="flex-between">
        <div className="flex-row">
          <h1 className="t-h1">Admin Settings</h1>
          <span className="badge badge-addendum">Stage 2 · Coming later</span>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setShowBackupAlert((prev) => !prev)}
        >
          Toggle backup alert
        </button>
      </div>

      {/* Stage 2 Roadmap Notice */}
      <div className="alert alert-info">
        <div className="alert-body">
          <InfoCircleIcon color="var(--primary)" />
          <span>
            <strong>Stage 2 preview (coming later):</strong> Self-service user management, branch
            cutoff configuration, and audit log viewer. In Stage 1, these are managed by branch IT.
          </span>
        </div>
      </div>

      {/* Backup-Failure Alert Slot */}
      {showBackupAlert && (
        <div role="alert" aria-live="assertive" className="alert alert-error">
          <div className="alert-body">
            <AlertCircleIcon />
            <div className="flex-col" style={{ gap: 2 }}>
              <span style={{ fontWeight: 600 }}>
                Nightly database backup failed ({today} 02:00 Asia/Colombo)
              </span>
              <span className="t-body">
                Target share <span className="t-mono">\\BRANCH-NAS\LunchBackups</span> was
                unreachable. Verify local network storage and retry.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setShowBackupAlert(false);
              showToast('Backup retry completed successfully.');
            }}
          >
            Retry backup
          </button>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="flex-row"
          role="tablist"
          aria-label="Admin sections"
          style={{
            padding: '8px 16px 0',
            borderBottom: '1px solid var(--border)',
            gap: 8,
          }}
        >
          {(
            [
              { id: 'users', label: 'Users' },
              { id: 'branch', label: 'Branch settings' },
              { id: 'audit', label: 'Audit log' },
            ] as { id: AdminTab; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className="btn btn-secondary"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  border: 0,
                  borderBottom: `2px solid ${isActive ? 'var(--primary)' : 'transparent'}`,
                  borderRadius: 0,
                  color: isActive ? 'var(--primary)' : 'var(--text-muted)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Users */}
        {activeTab === 'users' && (
          <section role="tabpanel" className="flex-col" style={{ padding: 16, gap: 12 }}>
            <div className="flex-between">
              <div className="flex-col" style={{ gap: 2 }}>
                <h2 className="t-h2">Branch users</h2>
                <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                  Add users, deactivate leavers, change roles, or reset 4-digit PINs.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setAddUserError(null);
                  setShowAddUser(true);
                }}
              >
                Add user
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Role</th>
                    <th scope="col">PIN</th>
                    <th scope="col">Status</th>
                    <th scope="col" style={{ textAlign: 'right' }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 600 }}>{u.name}</td>
                      <td>{u.role}</td>
                      <td className="t-mono" style={{ color: 'var(--text-muted)' }}>
                        {u.pinRequired ? '•••• (Set)' : 'Not required'}
                      </td>
                      <td>
                        {u.active ? (
                          <span className="badge badge-proceeded">
                            <CheckCircleIcon />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="badge badge-cancelled">
                            <span>Deactivated</span>
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleOpenChangeRole(u)}
                          >
                            Change role
                          </button>
                          {u.pinRequired && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => void handleResetPin(u)}
                            >
                              Reset PIN
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger"
                            disabled={u.id === currentUser.id}
                            onClick={() => void handleToggleActive(u.id)}
                          >
                            {u.active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: Branch Settings */}
        {activeTab === 'branch' && (
          <section role="tabpanel" className="flex-col" style={{ padding: 16, gap: 14, maxWidth: 560 }}>
            <div className="flex-col" style={{ gap: 2 }}>
              <h2 className="t-h2">Branch settings</h2>
              <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                Operational limits and daily finance report cutoff for Colombo Service Centre.
              </span>
            </div>

            <form className="flex-col" style={{ gap: 14 }} onSubmit={(e) => void handleSaveBranch(e)}>
              <div className="field-group">
                <label htmlFor="max-meals-input" className="field-label">
                  Max meals per vehicle per day
                </label>
                <input
                  id="max-meals-input"
                  type="number"
                  min={1}
                  max={10}
                  value={maxMeals}
                  onChange={(e) => setMaxMeals(Number(e.target.value) || 4)}
                  className="input t-mono"
                  style={{ width: 140 }}
                />
                <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
                  Default: 4 meals per vehicle registration number per calendar day.
                </span>
              </div>

              <div className="field-group">
                <label htmlFor="cutoff-time-input" className="field-label">
                  End-of-day report time (Asia/Colombo)
                </label>
                <input
                  id="cutoff-time-input"
                  type="time"
                  value={cutoffTime}
                  onChange={(e) => setCutoffTime(e.target.value)}
                  className="input t-mono"
                  style={{ width: 140 }}
                />
                <span className="t-meta" style={{ color: 'var(--text-muted)' }}>
                  Default: 15:30. Finance shows a warning banner when viewing today before this time.
                </span>
              </div>

              <div>
                <button type="submit" className="btn btn-primary">
                  Save branch settings
                </button>
              </div>
            </form>
          </section>
        )}

        {/* TAB 3: Audit Log */}
        {activeTab === 'audit' && (
          <section role="tabpanel" className="flex-col" style={{ padding: 16, gap: 12 }}>
            <div className="flex-col" style={{ gap: 2 }}>
              <h2 className="t-h2">System audit log</h2>
              <span className="t-body" style={{ color: 'var(--text-muted)' }}>
                Immutable log of user, role, PIN, and branch setting changes.
              </span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Actor</th>
                    <th scope="col">Action</th>
                    <th scope="col">Old value</th>
                    <th scope="col">New value</th>
                    <th scope="col">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.actorName}</td>
                      <td style={{ fontWeight: 600 }}>{entry.action}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{entry.oldValue}</td>
                      <td>{entry.newValue}</td>
                      <td className="t-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {entry.timeDisplay}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* Add User Modal */}
      <Modal
        open={showAddUser}
        onClose={() => setShowAddUser(false)}
        titleId="add-user-modal-title"
      >
        <h2 id="add-user-modal-title" className="t-h2">
          Add branch user
        </h2>
        <form className="flex-col" style={{ gap: 12 }} onSubmit={(e) => void handleAddUserSubmit(e)}>
          <div className="field-group">
            <label htmlFor="new-user-name" className="field-label">
              Full name
            </label>
            <input
              id="new-user-name"
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="e.g. Chamara Peris"
              className="input"
              required
              autoFocus
            />
          </div>
          <div className="field-group">
            <label htmlFor="new-user-role" className="field-label">
              Role
            </label>
            <select
              id="new-user-role"
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as Role)}
              className="select"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          {addUserError && (
            <div className="alert alert-error" role="alert">
              <div className="alert-body">
                <AlertCircleIcon />
                <span>{addUserError}</span>
              </div>
            </div>
          )}
          <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowAddUser(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Add user
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Role Modal */}
      <Modal
        open={roleTarget !== null}
        onClose={() => setRoleTarget(null)}
        titleId="change-role-modal-title"
      >
        <h2 id="change-role-modal-title" className="t-h2">
          Change role — {roleTarget?.name}
        </h2>
        <form className="flex-col" style={{ gap: 12 }} onSubmit={(e) => void handleConfirmChangeRole(e)}>
          <div className="field-group">
            <label htmlFor="change-role-select" className="field-label">
              Assigned role
            </label>
            <select
              id="change-role-select"
              value={nextRole}
              onChange={(e) => setNextRole(e.target.value as Role)}
              className="select"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRoleTarget(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save role
            </button>
          </div>
        </form>
      </Modal>

      <Toast message={toastMsg} />
    </main>
  );
}
