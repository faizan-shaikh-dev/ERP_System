import { useState } from 'react';
import { apiRequest, ApiError } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { AlertBanner, LanguageSwitcher } from '../components/ui.jsx';

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const [mode, setMode] = useState('login');
  const [resetTab, setResetTab] = useState('code');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [rcUsername, setRcUsername] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [rcNewPassword, setRcNewPassword] = useState('');

  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpNewPassword, setOtpNewPassword] = useState('');

  const handleLogin = async (event) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.loginFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetWithCode = async (event) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (rcNewPassword.length < 8) {
      setError(t('auth.min8Error'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password/reset-with-recovery-code', {
        method: 'POST',
        body: {
          username: rcUsername.trim(),
          recoveryCode: recoveryCode.trim(),
          newPassword: rcNewPassword,
        },
        skipUnauthorizedHandler: true,
      });
      setSuccess(t('auth.resetSuccessCodes', { count: res.unusedRecoveryCodes }));
      setRecoveryCode('');
      setRcNewPassword('');
      setUsername(rcUsername.trim());
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.resetFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    setError(null);
    setSuccess(null);
    if (!otpIdentifier.trim()) {
      setError(t('auth.usernameOrEmail'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password/request-otp', {
        method: 'POST',
        body: { identifier: otpIdentifier.trim() },
        skipUnauthorizedHandler: true,
      });
      setOtpSent(true);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.otpSendFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetWithOtp = async (event) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (otpNewPassword.length < 8) {
      setError(t('auth.min8Error'));
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/forgot-password/reset-with-otp', {
        method: 'POST',
        body: {
          identifier: otpIdentifier.trim(),
          otp: otpCode.trim(),
          newPassword: otpNewPassword,
        },
        skipUnauthorizedHandler: true,
      });
      setSuccess(t('auth.resetSuccess'));
      setOtpSent(false);
      setOtpCode('');
      setOtpNewPassword('');
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.otpInvalid'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div style={{ marginBottom: 14 }}>
        <LanguageSwitcher />
      </div>
      <div className="auth-card">
        <div className="auth-card-header">
          {mode === 'login' ? t('auth.adminLogin') : t('auth.resetPassword')}
        </div>
        <div className="auth-card-body">
          <div className="auth-brand">
            <div className="brand-mark">
              MA
              <span className="brand-mark-jar">AQUA</span>
            </div>
            <div>
              <h1 style={{ fontSize: 18, color: '#fff', fontWeight: 800 }}>{t('brandTitle')}</h1>
              <p style={{ fontSize: 12, color: '#cfe4ff' }}>{t('brandSub')}</p>
            </div>
          </div>

          {error && <div style={{ marginBottom: 12 }}><AlertBanner kind="error" message={error} onClose={() => setError(null)} /></div>}
          {success && <div style={{ marginBottom: 12 }}><AlertBanner kind="success" message={success} onClose={() => setSuccess(null)} /></div>}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label htmlFor="login-username">{t('auth.username')}</label>
                <input id="login-username" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>

              <div className="field">
                <label htmlFor="login-password">{t('auth.password')}</label>
                <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 4 }}>
                {submitting ? t('auth.signingIn') : t('auth.loginBtn')}
              </button>

              <button type="button" className="btn btn-sm" onClick={() => { setError(null); setSuccess(null); setMode('forgot'); }} style={{ alignSelf: 'center', marginTop: 4 }}>
                {t('auth.forgotPassword')}
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="tabs">
                <button type="button" className={`tab-btn ${resetTab === 'code' ? 'active' : ''}`} onClick={() => { setError(null); setResetTab('code'); }}>
                  {t('auth.recoveryCodeTab')}
                </button>
                <button type="button" className={`tab-btn ${resetTab === 'otp' ? 'active' : ''}`} onClick={() => { setError(null); setResetTab('otp'); }}>
                  {t('auth.emailOtpTab')}
                </button>
              </div>

              {resetTab === 'code' ? (
                <form onSubmit={handleResetWithCode} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="field">
                    <label htmlFor="rc-username">{t('auth.username')}</label>
                    <input id="rc-username" value={rcUsername} onChange={(e) => setRcUsername(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="rc-code">{t('auth.backupRecoveryCode')}</label>
                    <input id="rc-code" className="mono" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" required />
                  </div>
                  <div className="field">
                    <label htmlFor="rc-new-pw">{t('auth.newPasswordMin8')}</label>
                    <input id="rc-new-pw" type="password" minLength={8} value={rcNewPassword} onChange={(e) => setRcNewPassword(e.target.value)} required />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? t('auth.resetting') : t('auth.resetBtn')}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetWithOtp} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="field">
                    <label htmlFor="otp-ident">{t('auth.usernameOrEmail')}</label>
                    <input id="otp-ident" value={otpIdentifier} onChange={(e) => setOtpIdentifier(e.target.value)} required />
                  </div>
                  <button type="button" className="btn" disabled={submitting} onClick={() => void handleRequestOtp()}>
                    {submitting ? t('auth.sending') : otpSent ? t('auth.resendOtp') : t('auth.sendOtp')}
                  </button>
                  {otpSent && (
                    <>
                      <div className="field">
                        <label htmlFor="otp-code">{t('auth.enterOtp')}</label>
                        <input id="otp-code" className="mono" maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="123456" required />
                      </div>
                      <div className="field">
                        <label htmlFor="otp-new-pw">{t('auth.newPasswordMin8')}</label>
                        <input id="otp-new-pw" type="password" minLength={8} value={otpNewPassword} onChange={(e) => setOtpNewPassword(e.target.value)} required />
                      </div>
                      <button type="submit" className="btn btn-primary" disabled={submitting}>
                        {submitting ? t('auth.resetting') : t('auth.verifyOtpReset')}
                      </button>
                    </>
                  )}
                </form>
              )}

              <button type="button" className="btn btn-sm" onClick={() => { setError(null); setSuccess(null); setMode('login'); }} style={{ alignSelf: 'center' }}>
                {t('auth.backToLogin')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
