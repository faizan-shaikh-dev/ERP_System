import { db } from '../db.js';

export const healthController = {
  async live() {
    return { status: 'ok' };
  },

  async ready(request, reply) {
    try {
      await db.query('SELECT 1');
      return { status: 'ready', database: 'connected' };
    } catch (error) {
      request.log.error({ err: error }, 'Database readiness check failed');
      return reply.code(503).send({ status: 'not_ready', database: 'unavailable' });
    }
  },
};
