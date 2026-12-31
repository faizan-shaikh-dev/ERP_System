import { paymentController } from '../controllers/payment.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createPaymentSchema,
  getPaymentSchema,
  listPaymentsSchema,
  reversePaymentSchema,
} from '../schemas/payment.schema.js';

export default async function paymentRoutes(app) {
  app.get('/api/payments', protectedRead(app, { schema: listPaymentsSchema }), paymentController.list);
  app.get('/api/payments/:id', protectedRead(app, { schema: getPaymentSchema }), paymentController.getById);
  app.post('/api/payments', protectedWrite(app, { schema: createPaymentSchema }), paymentController.create);
  app.post('/api/payments/:id/reverse', protectedWrite(app, { schema: reversePaymentSchema }), paymentController.reverse);
}
