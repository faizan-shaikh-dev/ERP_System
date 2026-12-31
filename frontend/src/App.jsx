import { useState } from 'react';
import { Layout } from './components/Layout.jsx';
import { AlertBanner, LoadingState } from './components/ui.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { useLanguage } from './context/LanguageContext.jsx';
import { CustomersPage } from './pages/CustomersPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { DeliveriesPage } from './pages/DeliveriesPage.jsx';
import { DistributorsPage } from './pages/DistributorsPage.jsx';
import { InvoicesPage } from './pages/InvoicesPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OrdersPage } from './pages/OrdersPage.jsx';
import { PaymentsPage } from './pages/PaymentsPage.jsx';
import { ProductsPage } from './pages/ProductsPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

function TallyPlaceholderPage({ onNavigate }) {
  const { t } = useLanguage();
  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">{t('reports.tallyTitle')}</h2>
      </div>
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <AlertBanner kind="info" message={t('reports.tallyNotice')} />
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('balances')}>{t('reports.openBalanceList')}</button>
          <button type="button" className="btn" onClick={() => onNavigate('statement')}>{t('reports.openStatement')}</button>
        </div>
      </div>
    </div>
  );
}

function AppContent() {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const [page, setPage] = useState('invoices');

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
        <LoadingState label={t('checkingSession')} />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (page) {
      case 'dashboard': return <DashboardPage onNavigate={setPage} />;
      case 'distributors': return <DistributorsPage />;
      case 'customers': return <CustomersPage />;
      case 'products': return <ProductsPage />;
      case 'orders': return <OrdersPage />;
      case 'invoices': return <InvoicesPage />;
      case 'payments': return <PaymentsPage />;
      case 'deliveries': return <DeliveriesPage />;
      case 'balances': return <ReportsPage initialTab="balances" key="balances" />;
      case 'statement': return <ReportsPage initialTab="statement" key="statement" />;
      case 'paid': return <ReportsPage initialTab="paid" key="paid" />;
      case 'tally': return <TallyPlaceholderPage onNavigate={setPage} />;
      case 'settings': return <SettingsPage />;
      default: return <InvoicesPage />;
    }
  };

  return (
    <Layout activePage={page} onNavigate={setPage}>
      {renderPage()}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
