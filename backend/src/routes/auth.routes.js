import { createAuthController } from '../controllers/auth.controller.js';
import {
  protectedRead,
  protectedWrite,
  routeRateLimits,
} from '../middlewares/rate-limit.middleware.js';
import {
  changePasswordSchema,
  loginSchema,
  regenerateRecoveryCodesSchema,
  requestPasswordResetOtpSchema,
  resetPasswordWithOtpSchema,
  resetPasswordWithRecoveryCodeSchema,
  updateProfileSchema,
} from '../schemas/auth.schema.js';

export default async function authRoutes(app, options = {}) {
  const controller = createAuthController(app, { loginThrottle: options.loginThrottle });

  app.post('/api/auth/login', {
    schema: loginSchema,
    preHandler: [app.verifyOrigin],
    config: { rateLimit: routeRateLimits.authLogin },
  }, controller.login);

  app.get('/api/auth/me', protectedRead(app, {
    rateLimit: routeRateLimits.authSession,
  }), controller.me);

  app.patch('/api/auth/profile', protectedWrite(app, {
    schema: updateProfileSchema,
    rateLimit: routeRateLimits.write,
  }), controller.updateProfile);

  app.post('/api/auth/logout', {
    config: { rateLimit: routeRateLimits.authSession },
  }, controller.logout);

  app.post('/api/auth/change-password', protectedWrite(app, {
    schema: changePasswordSchema,
    rateLimit: routeRateLimits.authPasswordChange,
  }), controller.changePassword);

  app.post('/api/auth/recovery-codes/regenerate', protectedWrite(app, {
    schema: regenerateRecoveryCodesSchema,
    rateLimit: routeRateLimits.authPasswordChange,
  }), controller.regenerateRecoveryCodes);

  app.post('/api/auth/forgot-password/request-otp', {
    schema: requestPasswordResetOtpSchema,
    preHandler: [app.verifyOrigin],
    config: { rateLimit: routeRateLimits.authRecovery },
  }, controller.requestPasswordResetOtp);

  app.post('/api/auth/forgot-password/reset-with-otp', {
    schema: resetPasswordWithOtpSchema,
    preHandler: [app.verifyOrigin],
    config: { rateLimit: routeRateLimits.authLogin },
  }, controller.resetPasswordWithOtp);

  app.post('/api/auth/forgot-password/reset-with-recovery-code', {
    schema: resetPasswordWithRecoveryCodeSchema,
    preHandler: [app.verifyOrigin],
    config: { rateLimit: routeRateLimits.authRecovery },
  }, controller.resetPasswordWithRecoveryCode);
}
