import { healthController } from '../controllers/health.controller.js';
import { routeRateLimits } from '../middlewares/rate-limit.middleware.js';

export default async function healthRoutes(app) {
  app.get('/api/health/live', { config: { rateLimit: routeRateLimits.health } }, healthController.live);
  app.get('/api/health/ready', { config: { rateLimit: routeRateLimits.health } }, healthController.ready);
}
