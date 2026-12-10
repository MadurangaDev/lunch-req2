import React, { useCallback, useEffect, useState } from 'react';
import { lunchApi } from './api/localLunchApi.ts';
import { TopBar } from './components/TopBar.tsx';
import { BranchSettings, Role, User } from './domain/types.ts';
import { A4PrintLayoutPage } from './pages/A4PrintLayoutPage.tsx';
import { AdminSettingsPage } from './pages/AdminSettingsPage.tsx';
import { AdvisorHomePage } from './pages/AdvisorHomePage.tsx';
import { CrDashboardPage } from './pages/CrDashboardPage.tsx';
import { FinanceViewPage } from './pages/FinanceViewPage.tsx';
import { SignInPage } from './pages/SignInPage.tsx';
import { WindowsTrayHelperPage } from './pages/WindowsTrayHelperPage.tsx';

type RouteId = 'signin' | 'advisor' | 'cr' | 'finance' | 'print' | 'admin' | 'tray';

interface ParsedHash {
  route: RouteId;
  dateParam: string | null;
}

function roleToRoute(role: Role): string {
  switch (role) {
    case 'Advisor':
      return '#/advisor';
    case 'CR Officer':
      return '#/cr';
    case 'Finance':
      return '#/finance';
    case 'Admin':
      return '#/admin';
  }
}

function parseHashRoute(hash: string): ParsedHash {
  const cleaned = hash.replace(/^#/, '');
  const [pathPart, queryPart] = cleaned.split('?');
  const path = pathPart.replace(/^\/+/, '').toLowerCase();
  const params = new URLSearchParams(queryPart ?? '');
  const rawDate = params.get('date');
  const dateParam = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

  switch (path) {
    case 'advisor':
      return { route: 'advisor', dateParam };
    case 'cr':
      return { route: 'cr', dateParam };
    case 'finance':
      return { route: 'finance', dateParam };
    case 'print':
      return { route: 'print', dateParam };
    case 'admin':
      return { route: 'admin', dateParam };
    case 'tray':
      return { route: 'tray', dateParam };
    case 'signin':
    default:
      return { route: 'signin', dateParam };
  }
}

function navigateToHash(hash: string) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  }
}

export default function App() {
  const [today] = useState<string>(() => lunchApi.getTodayServiceDate());
  const [parsedHash, setParsedHash] = useState<ParsedHash>(() =>
    parseHashRoute(window.location.hash || '#/signin'),
  );
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [branch, setBranch] = useState<BranchSettings>({
    branchId: 'colombo-sc',
    branchName: 'Colombo Service Centre',
    maxMealsPerVehicle: 4,
    financeReportTime: '15:30',
  });
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [crSoundButton, setCrSoundButton] = useState<React.ReactNode>(null);

  useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = '#/signin';
    }
    const onHashChange = () => {
      setParsedHash(parseHashRoute(window.location.hash || '#/signin'));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const [sessionUser, branchSettings] = await Promise.all([
        lunchApi.getSession(),
        lunchApi.getBranchSettings(),
      ]);
      if (!active) return;
      setCurrentUser(sessionUser);
      setBranch(branchSettings);
      setHydrated(true);
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Enforce role-based route access cleanly
  useEffect(() => {
    if (!hydrated) return;
    const { route } = parsedHash;
    if (route === 'advisor' && currentUser?.role !== 'Advisor') {
      navigateToHash('#/signin');
    } else if (route === 'cr' && currentUser?.role !== 'CR Officer') {
      navigateToHash('#/signin');
    } else if (route === 'finance' && currentUser?.role !== 'Finance') {
      navigateToHash('#/signin');
    } else if (route === 'admin' && currentUser?.role !== 'Admin') {
      navigateToHash('#/signin');
    }
  }, [currentUser, hydrated, parsedHash]);

  // Clear CR topbar sound button when leaving CR route
  useEffect(() => {
    if (parsedHash.route !== 'cr') {
      setCrSoundButton(null);
    }
  }, [parsedHash.route]);

  const handleSwitchUser = useCallback(async () => {
    await lunchApi.logout();
    setCurrentUser(null);
    navigateToHash('#/signin');
  }, []);

  const handleSignedIn = useCallback((user: User) => {
    setCurrentUser(user);
    navigateToHash(roleToRoute(user.role));
  }, []);

  const handleOpenCrFromTray = useCallback(async () => {
    const session = await lunchApi.getSession();
    setCurrentUser(session);
    if (session?.role === 'CR Officer') {
      navigateToHash('#/cr');
    } else {
      navigateToHash('#/signin');
    }
  }, []);

  if (!hydrated) {
    return (
      <div className="app-shell">
        <main className="main-container">
          <div className="panel flex-col" style={{ gap: 10 }}>
            <div className="skeleton-bar" style={{ width: '35%' }} />
            <div className="skeleton-bar" style={{ width: '75%' }} />
          </div>
        </main>
      </div>
    );
  }

  // Standalone print sheet (no navigation chrome)
  if (parsedHash.route === 'print') {
    const printDate = parsedHash.dateParam ?? today;
    return (
      <A4PrintLayoutPage
        api={lunchApi}
        initialDate={printDate}
        today={today}
        onDateChange={(nextDate) => navigateToHash(`#/print?date=${nextDate}`)}
        onBack={() => {
          if (currentUser?.role === 'Finance') {
            navigateToHash('#/finance');
          } else if (currentUser) {
            navigateToHash(roleToRoute(currentUser.role));
          } else {
            navigateToHash('#/signin');
          }
        }}
      />
    );
  }

  // Standalone Windows Tray Helper companion sheet
  if (parsedHash.route === 'tray') {
    return (
      <WindowsTrayHelperPage
        api={lunchApi}
        currentUser={currentUser}
        onBackToSignIn={() => navigateToHash('#/signin')}
        onOpenCrDashboard={() => void handleOpenCrFromTray()}
      />
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        branchName={branch.branchName}
        serviceDate={today}
        currentUser={currentUser}
        onSwitchUser={() => void handleSwitchUser()}
        rightSlot={parsedHash.route === 'cr' ? crSoundButton : undefined}
      />

      {parsedHash.route === 'signin' && (
        <SignInPage
          api={lunchApi}
          onSignedIn={handleSignedIn}
          onNavigateRoute={navigateToHash}
        />
      )}

      {parsedHash.route === 'advisor' && currentUser?.role === 'Advisor' && (
        <AdvisorHomePage api={lunchApi} currentUser={currentUser} serviceDate={today} />
      )}

      {parsedHash.route === 'cr' && currentUser?.role === 'CR Officer' && (
        <CrDashboardPage
          api={lunchApi}
          currentUser={currentUser}
          today={today}
          onExposeSoundButton={setCrSoundButton}
          onNavigateRoute={navigateToHash}
        />
      )}

      {parsedHash.route === 'finance' && currentUser?.role === 'Finance' && (
        <FinanceViewPage
          api={lunchApi}
          today={today}
          onNavigatePrint={(date) => navigateToHash(`#/print?date=${date}`)}
        />
      )}

      {parsedHash.route === 'admin' && currentUser?.role === 'Admin' && (
        <AdminSettingsPage
          api={lunchApi}
          currentUser={currentUser}
          today={today}
          onBranchSettingsUpdated={(updated) => setBranch(updated)}
        />
      )}
    </div>
  );
}
