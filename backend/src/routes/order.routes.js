import { orderController } from '../controllers/order.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createOrderSchema,
  getOrderSchema,
  listOrdersSchema,
  updateOrderStatusSchema,
} from '../schemas/order.schema.js';

export default async function orderRoutes(app) {
  app.get('/api/orders', protectedRead(app, { schema: listOrdersSchema }), orderController.list);
  app.get('/api/orders/:id', protectedRead(app, { schema: getOrderSchema }), orderController.getById);
  app.post('/api/orders', protectedWrite(app, { schema: createOrderSchema }), orderController.create);
  app.patch('/api/orders/:id/status', protectedWrite(app, { schema: updateOrderStatusSchema }), orderController.updateStatus);
}
