import React from 'react';
import { AppShell } from './components/AppShell';
import { ArchiveScreen } from './screens/ArchiveScreen';
import { AuditAndProfileScreen } from './screens/AuditAndProfileScreen';
import { AuthScreen } from './screens/AuthScreen';
import { CustomersScreen } from './screens/CustomersScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { FinanceScreen } from './screens/FinanceScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { OrdersScreen } from './screens/OrdersScreen';
import { OwnerFinancialCenterScreen } from './screens/owner/OwnerFinancialCenterScreen';
import { PartnersScreen } from './screens/PartnersScreen';
import { PayrollSummaryScreen } from './screens/PayrollSummaryScreen';
import { PosPrinterWhatsAppScreen } from './screens/PosPrinterWhatsAppScreen';
import { ProductionControlCenterScreen } from './screens/ProductionControlCenterScreen';
import { ProductionQueueScreen } from './screens/ProductionQueueScreen';
import { QualityControlScreen } from './screens/QualityControlScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { ServicesAndCatalogScreen } from './screens/ServicesAndCatalogScreen';
import { TasksScreen } from './screens/TasksScreen';
import { TechniciansScreen } from './screens/TechniciansScreen';
import { WaitingListScreen } from './screens/WaitingListScreen';
import { ReShoesProvider, useReShoes } from './store/ReShoesContext';

const ReShoesRouter: React.FC = () => {
  const { activeMember, currentScreen } = useReShoes();

  if (!activeMember) {
    return <AuthScreen />;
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

  return <AppShell>{renderScreen()}</AppShell>;
};

export default function App() {
  return (
    <ReShoesProvider>
      <ReShoesRouter />
    </ReShoesProvider>
  );
}
