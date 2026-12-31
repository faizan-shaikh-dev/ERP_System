import { useEffect, useState } from 'react';
import { apiRequest, setCsrfToken } from '../api/client.js';
import { AlertBanner, LanguageSwitcher } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';

export function SettingsPage() {
  const { user, recovery, setUser, setRecovery } = useAuth();
  const { t } = useLanguage();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState(null);
  const [pwSuccess, setPwSuccess] = useState(null);

  const [rcPassword, setRcPassword] = useState('');
  const [rcSaving, setRcSaving] = useState(false);
  const [rcError, setRcError] = useState(null);
  const [generatedCodes, setGeneratedCodes] = useState(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
    setEmail(user?.email ?? '');
    setPhone(user?.phone ?? '');
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setProfileSaving(true);
    try {
      const res = await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: {
          displayName: displayName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
        },
      });
      setUser(res.user);
      setProfileSuccess(t('settings.accountUpdated'));
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update account details.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 8) {
      setPwError(t('settings.min8Error'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t('settings.passwordMismatch'));
      return;
    }

    setPwSaving(true);
    try {
      const res = await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCsrfToken(res.csrfToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(t('settings.passwordChanged'));
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleGenerateCodes = async (e) => {
    e.preventDefault();
    setRcError(null);
    setCopiedCodes(false);
    setRcSaving(true);
    try {
      const res = await apiRequest('/api/auth/recovery-codes/regenerate', {
        method: 'POST',
        body: { currentPassword: rcPassword },
      });
      setGeneratedCodes(res.recoveryCodes);
      setRecovery({ ...recovery, unusedRecoveryCodes: res.unusedRecoveryCodes });
      setRcPassword('');
    } catch (err) {
      setRcError(err instanceof Error ? err.message : 'Failed to generate recovery codes.');
    } finally {
      setRcSaving(false);
    }
  };

  const handleCopyCodes = async () => {
    if (!generatedCodes) return;
    try {
      await navigator.clipboard.writeText(generatedCodes.join('\n'));
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 2500);
    } catch {
      setRcError(t('copyFailed'));
    }
  };

  const handleDownloadCodes = () => {
    if (!generatedCodes) return;
    const text = [
      'Madhukar Aqua Pure Water ERP — Backup Recovery Codes',
      `Username: ${user?.username ?? ''}`,
      'Each code can be used ONCE on the Forgot Password screen.',
      'Keep this file safe and private.',
      '',
      ...generatedCodes,
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'madhukar-erp-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('languageLabel')}</h2>
        </div>
        <div className="card-body">
          <LanguageSwitcher />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('settings.editAccount')}</h2>
        </div>
        <div className="card-body">
          <p style={{ fontSize: 13, color: '#dceaff', marginBottom: 14 }}>
            {t('settings.usernameLabel')}: <strong className="mono">{user?.username}</strong> &nbsp;|&nbsp; {t('settings.roleLabel')}: <strong>{user?.role}</strong>
          </p>

          {profileError && <div style={{ marginBottom: 12 }}><AlertBanner kind="error" message={profileError} onClose={() => setProfileError(null)} /></div>}
          {profileSuccess && <div style={{ marginBottom: 12 }}><AlertBanner kind="success" message={profileSuccess} onClose={() => setProfileSuccess(null)} /></div>}

          <form onSubmit={handleSaveProfile} className="classic-form" style={{ margin: 0 }}>
            <div className="classic-row">
              <label htmlFor="acc-name">{t('settings.displayName')}</label>
              <input id="acc-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </div>
            <div className="classic-row">
              <label htmlFor="acc-phone">{t('settings.mobileNumber')}</label>
              <input id="acc-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 9876543210" />
            </div>
            <div className="classic-row">
              <label htmlFor="acc-email">{t('settings.emailId')}</label>
              <input id="acc-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="classic-actions">
              <button type="submit" className="btn btn-primary" disabled={profileSaving}>
                {profileSaving ? t('saving') : t('settings.saveAccount')}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('settings.changePassword')}</h2>
        </div>
        <div className="card-body">
          {pwError && <div style={{ marginBottom: 12 }}><AlertBanner kind="error" message={pwError} onClose={() => setPwError(null)} /></div>}
          {pwSuccess && <div style={{ marginBottom: 12 }}><AlertBanner kind="success" message={pwSuccess} onClose={() => setPwSuccess(null)} /></div>}

          <form onSubmit={handleChangePassword} className="classic-form" style={{ margin: 0 }}>
            <div className="classic-row">
              <label htmlFor="pw-current">{t('settings.currentPassword')}</label>
              <input id="pw-current" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
            </div>
            <div className="classic-row">
              <label htmlFor="pw-new">{t('settings.newPassword')}</label>
              <input id="pw-new" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required />
            </div>
            <div className="classic-row">
              <label htmlFor="pw-confirm">{t('settings.confirmPassword')}</label>
              <input id="pw-confirm" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
            </div>
            <div className="classic-actions">
              <button type="submit" className="btn btn-primary" disabled={pwSaving}>
                {pwSaving ? t('settings.updating') : t('settings.updatePassword')}
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('settings.recoveryTitle')}</h2>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">{t('settings.backupCodes')}</div>
              <div className="stat-value">{recovery.unusedRecoveryCodes} {t('settings.unused')}</div>
              <div className="stat-sub">{t('settings.freeOffline')}</div>
            </div>
            <div className="stat-card" style={{ borderLeftColor: recovery.emailOtpConfigured ? '#146335' : '#8c5200' }}>
              <div className="stat-label">{t('settings.emailOtpStatus')}</div>
              <div className="stat-value">{recovery.emailOtpConfigured ? t('settings.otpActive') : t('settings.otpInactive')}</div>
              <div className="stat-sub">
                {recovery.emailOtpConfigured ? t('settings.otpActiveSub') : t('settings.otpInactiveSub')}
              </div>
            </div>
          </div>

          {rcError && <AlertBanner kind="error" message={rcError} onClose={() => setRcError(null)} />}

          <form onSubmit={handleGenerateCodes} className="classic-form" style={{ margin: 0 }}>
            <div className="classic-row">
              <label htmlFor="rc-pw">{t('settings.confirmPassword')}</label>
              <input id="rc-pw" type="password" value={rcPassword} onChange={(e) => setRcPassword(e.target.value)} required />
            </div>
            <div className="classic-actions">
              <button type="submit" className="btn btn-primary" disabled={rcSaving}>
                {rcSaving ? t('settings.generating') : recovery.unusedRecoveryCodes > 0 ? t('settings.regenerateCodes') : t('settings.generateCodes')}
              </button>
            </div>
          </form>

          {generatedCodes && (
            <div className="statement-sheet" style={{ borderRadius: 4 }}>
              <div style={{ marginBottom: 10 }}>
                <strong style={{ color: '#991b1b' }}>{t('settings.saveCodesWarning')}</strong>{' '}
                <span style={{ fontSize: 12, color: '#4b5e78' }}>{t('settings.saveCodesSub')}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 8, marginBottom: 12 }}>
                {generatedCodes.map((code) => (
                  <div key={code} className="mono" style={{ background: '#f2f7fd', border: '1px solid #96adc9', padding: '8px 10px', textAlign: 'center', fontWeight: 700, color: '#08398a' }}>
                    {code}
                  </div>
                ))}
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn-primary" onClick={() => void handleCopyCodes()}>
                  {copiedCodes ? t('copied') : t('settings.copyAllCodes')}
                </button>
                <button type="button" className="btn" onClick={handleDownloadCodes}>{t('settings.downloadTxt')}</button>
              </div>
            </div>
          )}

          <p className="field-hint">
            {t('settings.cliHint')} <span className="mono">cd backend; npm run admin:reset-password</span>
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">{t('settings.pendingDecisions')}</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>{t('area')}</th>
                <th>{t('status')}</th>
              </tr>
            </thead>
            <tbody>
              <tr><td className="mono">A1</td><td>{t('settings.a1Area')}</td><td>{t('settings.a1Status')}</td></tr>
              <tr><td className="mono">A5</td><td>{t('settings.a5Area')}</td><td>{t('settings.a5Status')}</td></tr>
              <tr><td className="mono">A6</td><td>{t('settings.a6Area')}</td><td>{t('settings.a6Status')}</td></tr>
              <tr><td className="mono">A7</td><td>{t('settings.a7Area')}</td><td>{t('settings.a7Status')}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
