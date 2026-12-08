import React, { Suspense, lazy } from 'react';
import { AppShell } from './components/AppShell';
import { ReShoesProvider, useReShoes } from './store/ReShoesContext';
import { FIRESTORE_QUOTA_UPGRADE_URL, isFirestoreQuotaError } from './services/firestoreSync';

const ArchiveScreen = lazy(() => import('./screens/ArchiveScreen').then((m) => ({ default: m.ArchiveScreen })));
const AuditAndProfileScreen = lazy(() =>
  import('./screens/AuditAndProfileScreen').then((m) => ({ default: m.AuditAndProfileScreen }))
);
const AuthScreen = lazy(() => import('./screens/AuthScreen').then((m) => ({ default: m.AuthScreen })));
const CustomersScreen = lazy(() => import('./screens/CustomersScreen').then((m) => ({ default: m.CustomersScreen })));
const DashboardScreen = lazy(() => import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen })));
const FinanceScreen = lazy(() => import('./screens/FinanceScreen').then((m) => ({ default: m.FinanceScreen })));
const InventoryScreen = lazy(() => import('./screens/InventoryScreen').then((m) => ({ default: m.InventoryScreen })));
const OrdersScreen = lazy(() => import('./screens/OrdersScreen').then((m) => ({ default: m.OrdersScreen })));
const OwnerFinancialCenterScreen = lazy(() =>
  import('./screens/owner/OwnerFinancialCenterScreen').then((m) => ({ default: m.OwnerFinancialCenterScreen }))
);
const PartnersScreen = lazy(() => import('./screens/PartnersScreen').then((m) => ({ default: m.PartnersScreen })));
const PayrollSummaryScreen = lazy(() =>
  import('./screens/PayrollSummaryScreen').then((m) => ({ default: m.PayrollSummaryScreen }))
);
const PosPrinterWhatsAppScreen = lazy(() =>
  import('./screens/PosPrinterWhatsAppScreen').then((m) => ({ default: m.PosPrinterWhatsAppScreen }))
);
const ProductionControlCenterScreen = lazy(() =>
  import('./screens/ProductionControlCenterScreen').then((m) => ({ default: m.ProductionControlCenterScreen }))
);
const ProductionQueueScreen = lazy(() =>
  import('./screens/ProductionQueueScreen').then((m) => ({ default: m.ProductionQueueScreen }))
);
const QualityControlScreen = lazy(() =>
  import('./screens/QualityControlScreen').then((m) => ({ default: m.QualityControlScreen }))
);
const ReportsScreen = lazy(() => import('./screens/ReportsScreen').then((m) => ({ default: m.ReportsScreen })));
const ServicesAndCatalogScreen = lazy(() =>
  import('./screens/ServicesAndCatalogScreen').then((m) => ({ default: m.ServicesAndCatalogScreen }))
);
const TasksScreen = lazy(() => import('./screens/TasksScreen').then((m) => ({ default: m.TasksScreen })));
const TechniciansScreen = lazy(() =>
  import('./screens/TechniciansScreen').then((m) => ({ default: m.TechniciansScreen }))
);
const WaitingListScreen = lazy(() =>
  import('./screens/WaitingListScreen').then((m) => ({ default: m.WaitingListScreen }))
);
const SystemAuditEngineScreen = lazy(() =>
  import('./screens/SystemAuditEngineScreen').then((m) => ({ default: m.SystemAuditEngineScreen }))
);
const SystemArchitectureScreen = lazy(() =>
  import('./screens/SystemArchitectureScreen').then((m) => ({ default: m.SystemArchitectureScreen }))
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
  const { activeMember, currentScreen } = useReShoes();

  React.useEffect(() => {
    if (!activeMember) return;
    const prefetch = () => {
      void import('./screens/ProductionQueueScreen');
      if (activeMember.role === 'TECHNICIAN') {
        void import('./screens/TasksScreen');
        void import('./screens/DashboardScreen');
      } else {
        void import('./screens/DashboardScreen');
        void import('./screens/OrdersScreen');
      }
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = (
        window as unknown as {
          requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
          cancelIdleCallback?: (id: number) => void;
        }
      ).requestIdleCallback(prefetch, { timeout: 1500 });
      return () => {
        (
          window as unknown as {
            cancelIdleCallback?: (id: number) => void;
          }
        ).cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(prefetch, 400);
    return () => clearTimeout(timer);
  }, [activeMember]);

  if (!activeMember) {
    return (
      <Suspense fallback={<ScreenLoader />}>
        <AuthScreen />
      </Suspense>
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
        return <OwnerFinancialCenterScreen />;
      case 'uwsae_audit':
        return <SystemAuditEngineScreen />;
      case 'system_architecture':
        return <SystemArchitectureScreen />;
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <AppShell>
      <ScreenErrorBoundary>
        <Suspense fallback={<ScreenLoader />}>{renderScreen()}</Suspense>
      </ScreenErrorBoundary>
    </AppShell>
  );
};

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
  firestoreOperation: string | null;
  firestorePath: string | null;
  isQuota: boolean;
  isPermission: boolean;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, AppErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      firestoreOperation: null,
      firestorePath: null,
      isQuota: false,
      isPermission: false,
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    const raw = error?.message || 'Terjadi gangguan tak terduga pada aplikasi.';
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        const innerMsg = String(parsed.error || raw);
        const quota = isFirestoreQuotaError(innerMsg);
        const permission = /permission[-_ ]?denied|insufficient permissions/i.test(innerMsg);
        return {
          hasError: true,
          message: innerMsg,
          firestoreOperation: parsed.operationType ?? null,
          firestorePath: parsed.path ?? null,
          isQuota: quota,
          isPermission: permission,
        };
      }
    } catch {
      // Not JSON-encoded FirestoreErrorInfo
    }
    return {
      hasError: true,
      message: raw,
      firestoreOperation: null,
      firestorePath: null,
      isQuota: isFirestoreQuotaError(raw),
      isPermission: /permission[-_ ]?denied|insufficient permissions/i.test(raw),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--error)]/30 bg-[var(--surface-primary)] p-6 shadow-sm">
            <div className="text-base font-bold text-[var(--error)]">
              {this.state.isQuota
                ? 'Kuota Harian Cloud Firestore Tercapai'
                : this.state.isPermission
                  ? 'Akses Cloud Firestore Ditolak'
                  : 'Aplikasi Mengalami Gangguan'}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {this.state.isQuota
                ? 'Batas pembacaan/penulisan gratis Cloud Firestore tercapai untuk hari ini. Anda dapat mengaktifkan paket Blaze di Firebase Console agar sinkronisasi berjalan tanpa batas harian.'
                : this.state.isPermission
                  ? 'Sesi akun Google Anda tidak memiliki izin pada koleksi Cloud Firestore terkait. Pastikan Anda masuk menggunakan Gmail workshop yang terdaftar.'
                  : this.state.message}
            </p>
            {(this.state.firestoreOperation || this.state.firestorePath) && (
              <div className="mt-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
                Operasi: <span className="font-semibold text-[var(--text-primary)]">{this.state.firestoreOperation}</span>
                {this.state.firestorePath ? ` · Path: ${this.state.firestorePath}` : ''}
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  this.setState({
                    hasError: false,
                    message: '',
                    firestoreOperation: null,
                    firestorePath: null,
                    isQuota: false,
                    isPermission: false,
                  });
                  window.location.reload();
                }}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                Muat Ulang Aplikasi
              </button>
              {this.state.isQuota && (
                <a
                  href={FIRESTORE_QUOTA_UPGRADE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Buka Firebase Console
                </a>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ReShoesProvider>
        <ReShoesRouter />
      </ReShoesProvider>
    </AppErrorBoundary>
  );
}
