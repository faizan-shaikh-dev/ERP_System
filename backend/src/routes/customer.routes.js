import { customerController } from '../controllers/customer.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createCustomerSchema,
  getCustomerSchema,
  listCustomersSchema,
  updateCustomerSchema,
  updateCustomerStatusSchema,
} from '../schemas/customer.schema.js';

export default async function customerRoutes(app) {
  app.get('/api/customers', protectedRead(app, { schema: listCustomersSchema }), customerController.list);
  app.get('/api/customers/:id', protectedRead(app, { schema: getCustomerSchema }), customerController.getById);
  app.post('/api/customers', protectedWrite(app, { schema: createCustomerSchema }), customerController.create);
  app.patch('/api/customers/:id', protectedWrite(app, { schema: updateCustomerSchema }), customerController.update);
  app.patch('/api/customers/:id/status', protectedWrite(app, { schema: updateCustomerStatusSchema }), customerController.updateStatus);
}
