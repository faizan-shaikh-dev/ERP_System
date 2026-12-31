import { db } from '../db.js';
import { serializeErrorForLog } from '../lib/errors.js';

export const healthController = {
  async live() {
    return { status: 'ok' };
  },

  async ready(request, reply) {
    try {
      await db.query('SELECT 1');
      return { status: 'ready', database: 'connected' };
    } catch (error) {
      const safeError = serializeErrorForLog(error);
      request.log.error(
        { error: safeError },
        `Database readiness check failed [${safeError.code ?? safeError.name}]: ${safeError.message}`,
      );
      return reply.code(503).send({ status: 'not_ready', database: 'unavailable' });
    }
  },
};
