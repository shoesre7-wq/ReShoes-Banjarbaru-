import React, { Suspense, lazy, useEffect } from 'react';
import { AppShell } from './components/AppShell';
import { OfflineIndicator } from './components/PWAInstall';
import { ReShoesProvider, useReShoes } from './store/ReShoesContext';
import {
  ensureGlobalNativeBackBridge,
  installApkTactileHaptics,
  registerNativeBackHandler,
} from './utils/nativeMotion';

function isDynamicImportFetchError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk .* failed|networkerror|fetch failed/i.test(
    msg
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  retries = 2
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await loader();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportFetchError(err) || attempt === retries) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
    throw lastError;
  });
}

const ArchiveScreen = lazyWithRetry(() => import('./screens/ArchiveScreen').then((m) => ({ default: m.ArchiveScreen })));
const AuditAndProfileScreen = lazyWithRetry(() =>
  import('./screens/AuditAndProfileScreen').then((m) => ({ default: m.AuditAndProfileScreen }))
);
const AuthScreen = lazyWithRetry(() => import('./screens/AuthScreen').then((m) => ({ default: m.AuthScreen })));
const CustomersScreen = lazyWithRetry(() =>
  import('./screens/CustomersScreen').then((m) => ({ default: m.CustomersScreen }))
);
const DashboardScreen = lazyWithRetry(() =>
  import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen }))
);
const FinanceScreen = lazyWithRetry(() => import('./screens/FinanceScreen').then((m) => ({ default: m.FinanceScreen })));
const InventoryScreen = lazyWithRetry(() =>
  import('./screens/InventoryScreen').then((m) => ({ default: m.InventoryScreen }))
);
const OrdersScreen = lazyWithRetry(() => import('./screens/OrdersScreen').then((m) => ({ default: m.OrdersScreen })));
const OwnerFinancialCenterScreen = lazyWithRetry(() =>
  import('./screens/owner/OwnerFinancialCenterScreen').then((m) => ({ default: m.OwnerFinancialCenterScreen }))
);
const PartnersScreen = lazyWithRetry(() =>
  import('./screens/PartnersScreen').then((m) => ({ default: m.PartnersScreen }))
);
const PayrollSummaryScreen = lazyWithRetry(() =>
  import('./screens/PayrollSummaryScreen').then((m) => ({ default: m.PayrollSummaryScreen }))
);
const PosPrinterWhatsAppScreen = lazyWithRetry(() =>
  import('./screens/PosPrinterWhatsAppScreen').then((m) => ({ default: m.PosPrinterWhatsAppScreen }))
);
const ProductionControlCenterScreen = lazyWithRetry(() =>
  import('./screens/ProductionControlCenterScreen').then((m) => ({ default: m.ProductionControlCenterScreen }))
);
const ProductionQueueScreen = lazyWithRetry(() =>
  import('./screens/ProductionQueueScreen').then((m) => ({ default: m.ProductionQueueScreen }))
);
const QualityControlScreen = lazyWithRetry(() =>
  import('./screens/QualityControlScreen').then((m) => ({ default: m.QualityControlScreen }))
);
const ReportsScreen = lazyWithRetry(() => import('./screens/ReportsScreen').then((m) => ({ default: m.ReportsScreen })));
const ServicesAndCatalogScreen = lazyWithRetry(() =>
  import('./screens/ServicesAndCatalogScreen').then((m) => ({ default: m.ServicesAndCatalogScreen }))
);
const TasksScreen = lazyWithRetry(() => import('./screens/TasksScreen').then((m) => ({ default: m.TasksScreen })));
const TechniciansScreen = lazyWithRetry(() =>
  import('./screens/TechniciansScreen').then((m) => ({ default: m.TechniciansScreen }))
);
const WaitingListScreen = lazyWithRetry(() =>
  import('./screens/WaitingListScreen').then((m) => ({ default: m.WaitingListScreen }))
);
const SystemAuditEngineScreen = lazyWithRetry(() =>
  import('./screens/SystemAuditEngineScreen').then((m) => ({ default: m.SystemAuditEngineScreen }))
);
const SystemArchitectureScreen = lazyWithRetry(() =>
  import('./screens/SystemArchitectureScreen').then((m) => ({ default: m.SystemArchitectureScreen }))
);
const CompanyVisionMissionScreen = lazyWithRetry(() =>
  import('./screens/CompanyVisionMissionScreen').then((m) => ({ default: m.CompanyVisionMissionScreen }))
);
const SopLibraryScreen = lazyWithRetry(() =>
  import('./screens/SopLibraryScreen').then((m) => ({ default: m.SopLibraryScreen }))
);
const AttendanceSelfServiceScreen = lazyWithRetry(() =>
  import('./screens/AttendanceSelfServiceScreen').then((m) => ({ default: m.AttendanceSelfServiceScreen }))
);
const HrManagementScreen = lazyWithRetry(() =>
  import('./screens/HrManagementScreen').then((m) => ({ default: m.HrManagementScreen }))
);
const KasDapurScreen = lazyWithRetry(() =>
  import('./screens/KasDapurScreen').then((m) => ({ default: m.KasDapurScreen }))
);
const ReportCenterScreen = lazyWithRetry(() =>
  import('./screens/ReportCenterScreen').then((m) => ({ default: m.ReportCenterScreen }))
);

const ScreenLoader: React.FC = () => (
  <div className="flex min-h-[240px] items-center justify-center p-6">
    <div className="inline-flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)]">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
      <span>Memuat modul...</span>
    </div>
  </div>
);

class ScreenErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Gagal memuat modul tampilan.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-md rounded-2xl border border-[var(--error)]/30 bg-[var(--surface-primary)] p-5 text-center">
          <div className="text-sm font-bold text-[var(--error)]">Modul Mengalami Gangguan</div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
            className="mt-3 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
          >
            Muat Ulang Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const ReShoesRouter: React.FC = () => {
  const {
    activeMember,
    isOwner,
    currentScreen,
    setCurrentScreen,
    isResumingSession,
    cloudRestoringBoot,
  } = useReShoes();

  useEffect(() => {
    if (!activeMember) return;
    const homeScreen = activeMember.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard';
    return registerNativeBackHandler(() => {
      if (currentScreen !== homeScreen) {
        setCurrentScreen(homeScreen);
        return true;
      }
      return false;
    });
  }, [activeMember, currentScreen, setCurrentScreen]);

  useEffect(() => {
    if (!activeMember || typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('connect_drive') !== '1') return;
      sessionStorage.setItem('reshoes_connect_drive_prompt', '1');
      params.delete('connect_drive');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      setCurrentScreen('audit_profile');
    } catch {
      // Ignore URL/storage errors
    }
  }, [activeMember, setCurrentScreen]);

  React.useEffect(() => {
    if (!activeMember) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let cancelled = false;
    const loaders: Array<() => Promise<unknown>> = [
      () => import('./screens/ProductionQueueScreen'),
    ];
    if (activeMember.role === 'TECHNICIAN') {
      loaders.push(
        () => import('./screens/TasksScreen'),
        () => import('./screens/AttendanceSelfServiceScreen')
      );
    } else {
      loaders.push(
        () => import('./screens/OrdersScreen'),
        () => import('./screens/QualityControlScreen')
      );
    }

    const prefetch = () => {
      void (async () => {
        for (const load of loaders) {
          if (cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
          try {
            await load();
          } catch {
            // Silently ignore transient prefetch failures (e.g. server restart or offline blip)
            return;
          }
        }
      })();
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = (
        window as unknown as {
          requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
          cancelIdleCallback?: (id: number) => void;
        }
      ).requestIdleCallback(prefetch, { timeout: 2500 });
      return () => {
        cancelled = true;
        (
          window as unknown as {
            cancelIdleCallback?: (id: number) => void;
          }
        ).cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(prefetch, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeMember]);

  if (!activeMember) {
    if (isResumingSession) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 text-center shadow-sm">
            <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
            <div className="text-sm font-extrabold text-[var(--text-primary)]">Memulihkan Sesi Gmail...</div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Menyambungkan kembali akun workshop Anda secara otomatis tanpa perlu login ulang.
            </p>
          </div>
        </div>
      );
    }
    return (
      <Suspense fallback={<ScreenLoader />}>
        <AuthScreen />
      </Suspense>
    );
  }

  if (cloudRestoringBoot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
        <div className="w-full max-w-md rounded-2xl border border-[var(--brand-gold)]/40 bg-[var(--surface-primary)] p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[var(--brand-gold)] border-t-transparent" />
          <div className="text-sm font-extrabold text-[var(--text-primary)]">
            Menyinkronkan Single Source of Truth (Google Drive Live &amp; Server)...
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Server baru aktif kembali dari mode siaga. Order, sepatu, antrean, akun staf, dan data workshop sedang dipulihkan otomatis dari penyimpanan terpusat.
          </p>
        </div>
      </div>
    );
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case 'dashboard':
        return <DashboardScreen />;
      case 'production_queue':
        return <ProductionQueueScreen />;
      case 'production_control_center':
        return <ProductionControlCenterScreen />;
      case 'waiting_list':
        return <WaitingListScreen />;
      case 'tasks':
        return <TasksScreen />;
      case 'qc':
        return <QualityControlScreen />;
      case 'finance':
        return <FinanceScreen />;
      case 'payroll_summary':
        return <PayrollSummaryScreen />;
      case 'orders':
        return <OrdersScreen />;
      case 'customers':
        return <CustomersScreen />;
      case 'partners':
        return <PartnersScreen />;
      case 'services':
        return <ServicesAndCatalogScreen />;
      case 'inventory':
        return <InventoryScreen />;
      case 'technicians':
        return <TechniciansScreen />;
      case 'pos_printer_wa':
        return <PosPrinterWhatsAppScreen />;
      case 'reports':
        return <ReportsScreen />;
      case 'archive':
        return <ArchiveScreen />;
      case 'audit_profile':
        return <AuditAndProfileScreen />;
      case 'owner_financial_center':
        return isOwner ? <OwnerFinancialCenterScreen /> : <DashboardScreen />;
      case 'owner_marketing':
        return isOwner ? <OwnerFinancialCenterScreen initialSection="MARKETING" /> : <DashboardScreen />;
      case 'uwsae_audit':
        return <SystemAuditEngineScreen />;
      case 'system_architecture':
        return <SystemArchitectureScreen />;
      case 'company_vision_mission':
        return <CompanyVisionMissionScreen />;
      case 'sop_library':
        return <SopLibraryScreen />;
      case 'absensi_saya':
        return <AttendanceSelfServiceScreen />;
      case 'hr_management':
        return <HrManagementScreen />;
      case 'kas_dapur':
        return <KasDapurScreen />;
      case 'report_center':
        return <ReportCenterScreen />;
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <AppShell>
      <ScreenErrorBoundary>
        <div key={currentScreen} className="rn-screen-enter">
          <Suspense fallback={<ScreenLoader />}>{renderScreen()}</Suspense>
        </div>
      </ScreenErrorBoundary>
    </AppShell>
  );
};

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, AppErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    const raw = error?.message || 'Terjadi gangguan tak terduga pada aplikasi.';
    return {
      hasError: true,
      message: raw,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--error)]/30 bg-[var(--surface-primary)] p-6 shadow-sm">
            <div className="text-base font-bold text-[var(--error)]">Aplikasi Mengalami Gangguan</div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{this.state.message}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  this.setState({
                    hasError: false,
                    message: '',
                  });
                  window.location.reload();
                }}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  useEffect(() => {
    ensureGlobalNativeBackBridge();
    return installApkTactileHaptics();
  }, []);

  return (
    <AppErrorBoundary>
      <ReShoesProvider>
        <ReShoesRouter />
        <OfflineIndicator />
      </ReShoesProvider>
    </AppErrorBoundary>
  );
}
