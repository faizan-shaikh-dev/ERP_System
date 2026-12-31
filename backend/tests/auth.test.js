import assert from 'node:assert/strict';
import test from 'node:test';
import { LoginThrottle } from '../src/lib/login-throttle.js';
import { buildCookieHeader, parseCookies, setupAppTestEnv } from './helpers/test-env.js';

test('auth, CSRF, session revocation, audit redaction, and rate limiting', async () => {
  const throttle = new LoginThrottle({ maxAttempts: 5, windowMs: 60_000 });
  const env = await setupAppTestEnv({ prefix: 'erp_auth_test', loginThrottle: throttle });

  try {
    const { app, db, config, adminPassword, adminHash, loginAsAdmin } = env;

    // Health checks with route-level rate-limit headers & security/no-store headers
    const live = await app.inject({ method: 'GET', url: '/api/health/live' });
    assert.equal(live.statusCode, 200);
    assert.equal(live.headers['x-ratelimit-limit'], '60');
    assert.equal(live.headers['cache-control'], 'no-store');
    assert.equal(live.headers['referrer-policy'], 'no-referrer');
    assert.match(String(live.headers['content-security-policy']), /default-src 'none'/);

    const ready = await app.inject({ method: 'GET', url: '/api/health/ready' });
    assert.equal(ready.statusCode, 200);

    // Login CSRF blocked (disallowed Origin or cross-site fetch metadata)
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: 'https://evil.example' },
      payload: { username: 'testadmin', password: adminPassword },
    })).statusCode, 403);
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'sec-fetch-site': 'cross-site' },
      payload: { username: 'testadmin', password: adminPassword },
    })).statusCode, 403);

    // Forged JWT missing issuer/audience rejected even if signed with same secret
    const forgedToken = app.jwt.sign({ sub: '1', username: 'testadmin', role: 'admin', tv: 1 }, { iss: 'wrong-issuer', aud: 'wrong-aud' });
    assert.equal((await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `erp_session=${forgedToken}` },
    })).statusCode, 401);

    // Unauthenticated /me rejected
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode, 401);

    // Username lockout after 5 failures
    for (let i = 0; i < 5; i += 1) {
      const fail = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.0.0.10',
        payload: { username: 'lockeduser', password: 'wrong' },
      });
      assert.equal(fail.statusCode, 401);
    }
    const locked = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: '10.0.0.10',
      payload: { username: 'lockeduser', password: 'wrong' },
    });
    assert.equal(locked.statusCode, 429);

    // Route-level login rate limit (8 per 15 min) from a separate IP
    let rateLimitedRes;
    for (let i = 0; i < 9; i += 1) {
      rateLimitedRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '10.0.0.20',
        payload: { username: ' ', password: 'x' },
      });
    }
    assert.equal(rateLimitedRes.statusCode, 429);
    assert.equal(rateLimitedRes.json().code, 'RATE_LIMITED');
    assert.ok(rateLimitedRes.headers['retry-after']);

    // Login success & cookie flags
    const session = await loginAsAdmin();
    const rawCookies = Array.isArray(session.res.headers['set-cookie'])
      ? session.res.headers['set-cookie'].join('\n')
      : String(session.res.headers['set-cookie']);
    assert.match(rawCookies, /erp_session=.*HttpOnly/i);
    assert.match(rawCookies, /erp_session=.*SameSite=Strict/i);
    assert.equal(session.cookies.erp_csrf, session.body.csrfToken);

    // Authenticated /me succeeds
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: session.readHeaders });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.username, 'testadmin');
    assert.equal(me.json().recovery.unusedRecoveryCodes, 0);

    // Edit account details (display name, email, mobile number)
    const badEmail = await app.inject({
      method: 'PATCH',
      url: '/api/auth/profile',
      headers: session.authHeaders,
      payload: { displayName: 'Owner Name', email: 'not-an-email', phone: '09876543210' },
    });
    assert.equal(badEmail.statusCode, 400);

    const profRes = await app.inject({
      method: 'PATCH',
      url: '/api/auth/profile',
      headers: session.authHeaders,
      payload: { displayName: 'Madhukar Owner', email: 'owner@example.com', phone: '09876543210' },
    });
    assert.equal(profRes.statusCode, 200);
    assert.equal(profRes.json().user.email, 'owner@example.com');
    assert.equal(profRes.json().user.phone, '09876543210');

    // Regenerate 8 single-use backup recovery codes (requires current password)
    const badRc = await app.inject({
      method: 'POST',
      url: '/api/auth/recovery-codes/regenerate',
      headers: session.authHeaders,
      payload: { currentPassword: 'wrong-password' },
    });
    assert.equal(badRc.statusCode, 401);

    const rcRes = await app.inject({
      method: 'POST',
      url: '/api/auth/recovery-codes/regenerate',
      headers: session.authHeaders,
      payload: { currentPassword: adminPassword },
    });
    assert.equal(rcRes.statusCode, 200);
    const codes = rcRes.json().recoveryCodes;
    assert.equal(codes.length, 8);
    assert.equal(rcRes.json().unusedRecoveryCodes, 8);

    // Request Email OTP returns honest 503 when SMTP is unconfigured
    const otpReqUnconf = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/request-otp',
      payload: { identifier: 'owner@example.com' },
    });
    assert.equal(otpReqUnconf.statusCode, 503);
    assert.equal(otpReqUnconf.json().code, 'SMTP_NOT_CONFIGURED');

    // Reset password using one-time Recovery Code
    const resetPw1 = 'ResetPass#11';
    const resetViaCode = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset-with-recovery-code',
      payload: { username: 'testadmin', recoveryCode: codes[0], newPassword: resetPw1 },
    });
    assert.equal(resetViaCode.statusCode, 200);
    assert.equal(resetViaCode.json().unusedRecoveryCodes, 7);

    // Reusing the same recovery code MUST fail
    const reuseCode = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset-with-recovery-code',
      payload: { username: 'testadmin', recoveryCode: codes[0], newPassword: 'AnotherPass#22' },
    });
    assert.equal(reuseCode.statusCode, 401);

    // Old session revoked after recovery code reset
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: session.readHeaders })).statusCode, 401);

    // Reset password via Email OTP (simulate hashed OTP row stored in DB)
    const { hashSecretCode } = await import('../src/lib/recovery.js');
    const [[userRow]] = await db.execute('SELECT id FROM app_users WHERE username = ? LIMIT 1', ['testadmin']);
    const validOtp = '842917';
    const otpHash = hashSecretCode(`otp:${userRow.id}:${validOtp}`);
    await db.execute(
      'INSERT INTO password_reset_otps (user_id, otp_hash, attempts, expires_at) VALUES (?, ?, 0, DATE_ADD(CURRENT_TIMESTAMP(6), INTERVAL 10 MINUTE))',
      [userRow.id, otpHash],
    );

    const wrongOtp = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset-with-otp',
      payload: { identifier: 'owner@example.com', otp: '111111', newPassword: 'OtpNewPass#33' },
    });
    assert.equal(wrongOtp.statusCode, 401);

    const okOtp = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset-with-otp',
      payload: { identifier: 'owner@example.com', otp: validOtp, newPassword: adminPassword },
    });
    assert.equal(okOtp.statusCode, 200);

    // Reusing the same OTP MUST fail
    const reuseOtp = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password/reset-with-otp',
      payload: { identifier: 'owner@example.com', otp: validOtp, newPassword: 'OtpReuse#44' },
    });
    assert.equal(reuseOtp.statusCode, 401);

    // Fresh login works with restored adminPassword
    const session2 = await loginAsAdmin(adminPassword);
    const newPassword = 'UpdatedAdminPassword#456';

    // CSRF defenses
    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: session2.readHeaders,
      payload: { currentPassword: adminPassword, newPassword },
    })).statusCode, 403);

    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { ...session2.authHeaders, origin: 'https://evil.example' },
      payload: { currentPassword: adminPassword, newPassword },
    })).statusCode, 403);

    assert.equal((await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: { ...session2.authHeaders, 'sec-fetch-site': 'cross-site' },
      payload: { currentPassword: adminPassword, newPassword },
    })).statusCode, 403);

    // Valid password change rotates cookies and revokes old session
    const chg = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      headers: session2.authHeaders,
      payload: { currentPassword: adminPassword, newPassword },
    });
    assert.equal(chg.statusCode, 200);
    const rotatedCookies = parseCookies(chg.headers['set-cookie']);
    const rotatedRead = { cookie: buildCookieHeader(rotatedCookies) };
    const rotatedAuth = {
      cookie: rotatedRead.cookie,
      'x-csrf-token': rotatedCookies.erp_csrf,
      origin: config.webOrigin,
    };

    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: session2.readHeaders })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: rotatedRead })).statusCode, 200);

    // Logout requires CSRF and revokes session server-side
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/logout', headers: rotatedRead })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/logout', headers: rotatedAuth })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: rotatedRead })).statusCode, 401);

    // Audit events contain expected actions and zero secrets/OTPs/recovery codes
    const [events] = await db.query('SELECT action, before_data, after_data FROM audit_events');
    const actions = events.map((e) => e.action);
    for (const expected of [
      'auth.login.failed',
      'auth.login.success',
      'auth.profile_updated',
      'auth.recovery_codes_regenerated',
      'auth.password_reset_via_recovery_code',
      'auth.password_reset_via_otp',
      'auth.password_changed',
      'auth.logout',
    ]) {
      assert.ok(actions.includes(expected), `Missing audit action ${expected}`);
    }
    const serialized = JSON.stringify(events);
    assert.ok(!serialized.includes(adminPassword));
    assert.ok(!serialized.includes(newPassword));
    assert.ok(!serialized.includes(resetPw1));
    assert.ok(!serialized.includes(validOtp));
    assert.ok(!serialized.includes(codes[0]));
    assert.ok(!serialized.includes(adminHash));
  } finally {
    await env.teardown();
  }
});
