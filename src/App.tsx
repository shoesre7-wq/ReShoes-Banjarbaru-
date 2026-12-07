import React, { Suspense, lazy } from 'react';
import { AppShell } from './components/AppShell';
import { ReShoesProvider, useReShoes } from './store/ReShoesContext';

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

const ScreenLoader: React.FC = () => (
  <div className="flex min-h-[240px] items-center justify-center p-6">
    <div className="inline-flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)]">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
      <span>Memuat modul...</span>
    </div>
  </div>
);

const ReShoesRouter: React.FC = () => {
  const { activeMember, currentScreen } = useReShoes();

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
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <AppShell>
      <Suspense fallback={<ScreenLoader />}>{renderScreen()}</Suspense>
    </AppShell>
  );
};

export default function App() {
  return (
    <ReShoesProvider>
      <ReShoesRouter />
    </ReShoesProvider>
  );
}
