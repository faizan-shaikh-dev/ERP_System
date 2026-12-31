import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { todayIsoDate } from '../lib/format.js';
import { LanguageSwitcher } from './ui.jsx';

export function Layout({ activePage, onNavigate, children }) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef(null);

  const primaryNav = [
    { id: 'dashboard', label: t('nav.dashboard') },
    { id: 'invoices', label: t('nav.billing') },
    { id: 'orders', label: t('nav.orders') },
    { id: 'payments', label: t('nav.payments') },
    { id: 'paid', label: t('nav.paid') },
    { id: 'deliveries', label: t('nav.deliveries') },
    { id: 'balances', label: t('nav.balances') },
    { id: 'statement', label: t('nav.statement') },
    { id: 'tally', label: t('nav.tally') },
  ];

  const profileNav = [
    { id: 'distributors', label: t('nav.addDistributor') },
    { id: 'products', label: t('nav.products') },
    { id: 'customers', label: t('nav.customers') },
    { id: 'settings', label: t('nav.changePassword') },
    { id: 'invoices', label: t('nav.billPrint') },
    { id: 'orders', label: t('nav.orderPrint') },
  ];

  const pageLabels = {
    dashboard: t('nav.dashboard'),
    invoices: t('nav.billing'),
    orders: t('nav.orders'),
    payments: t('nav.payments'),
    paid: t('nav.paid'),
    deliveries: t('nav.deliveries'),
    balances: t('nav.balances'),
    statement: t('nav.statement'),
    tally: t('nav.tally'),
    distributors: t('distributors.title'),
    products: t('nav.products'),
    customers: t('nav.customers'),
    settings: t('nav.settings'),
  };

  useEffect(() => {
    const onDocClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const go = (page) => {
    setProfileOpen(false);
    setMobileMenuOpen(false);
    onNavigate(page);
  };

  const currentLabel = pageLabels[activePage] ?? t('brandTitle');

  return (
    <div className="app-shell">
      <div className="utility-bar">
        <span className="utility-item">{t('mobileLabel')}: +91-959-576-6378</span>
        <span className="utility-meta">
          <LanguageSwitcher />
          <span className="utility-sep utility-hide-sm">|</span>
          <span className="utility-hide-sm">{t('dateLabel')}: {todayIsoDate()}</span>
          <span className="utility-sep">|</span>
          <span>{t('adminLabel')}: <strong>{user?.displayName ?? user?.username}</strong></span>
        </span>
      </div>

      <header className="brand-banner">
        <div className="brand-banner-left">
          <div className="banner-logo-box" aria-hidden="true">
            <div className="banner-logo-jar">MA</div>
            <span className="banner-logo-text">{t('pureWater')}</span>
          </div>
          <div className="brand-banner-text">
            <h1 className="brand-banner-title">{t('brandTitle')}</h1>
            <p className="brand-banner-sub">{t('brandSub')}</p>
          </div>
        </div>
        <div className="brand-banner-right">
          <span>{todayIsoDate()}</span>
        </div>
      </header>

      <nav className="top-navbar" aria-label="Main navigation">
        <div className="mobile-nav-bar">
          <button
            type="button"
            className="mobile-nav-toggle"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-controls="main-nav-links"
          >
            <span className="hamburger-icon" aria-hidden="true">{mobileMenuOpen ? '✕' : '☰'}</span>
            <span>{t('menu')}</span>
          </button>
          <span className="mobile-current-page">{currentLabel}</span>
          <button type="button" className="topnav-btn topnav-logout mobile-logout-btn" onClick={() => void logout()}>
            {t('nav.logout')}
          </button>
        </div>

        <div id="main-nav-links" className={`topnav-links ${mobileMenuOpen ? 'open' : ''}`}>
          <button
            type="button"
            className={`topnav-btn ${activePage === 'dashboard' ? 'active' : ''}`}
            onClick={() => go('dashboard')}
          >
            {t('nav.dashboard')}
          </button>

          <div className="topnav-dropdown desktop-only-nav" ref={dropdownRef}>
            <button
              type="button"
              className={`topnav-btn ${['distributors', 'products', 'customers', 'settings'].includes(activePage) ? 'active' : ''}`}
              onClick={() => setProfileOpen((v) => !v)}
              aria-expanded={profileOpen}
            >
              {t('nav.profile')} ▾
            </button>
            {profileOpen && (
              <div className="dropdown-menu">
                {profileNav.map((item) => (
                  <button key={`${item.id}-${item.label}`} type="button" className="dropdown-item" onClick={() => go(item.id)}>
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {primaryNav.slice(1).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`topnav-btn ${activePage === item.id ? 'active' : ''}`}
              onClick={() => go(item.id)}
            >
              {item.label}
            </button>
          ))}

          <div className="mobile-profile-section">
            <div className="mobile-section-label">{t('profileMasters')}</div>
            {profileNav.map((item) => (
              <button
                key={`m-${item.id}-${item.label}`}
                type="button"
                className={`topnav-btn ${activePage === item.id ? 'active' : ''}`}
                onClick={() => go(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button type="button" className="topnav-btn topnav-logout desktop-logout-btn" onClick={() => void logout()}>
            {t('nav.logout')}
          </button>
        </div>
      </nav>

      <main className="content">{children}</main>
    </div>
  );
}
