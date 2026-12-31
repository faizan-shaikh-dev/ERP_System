import { deliveryController } from '../controllers/delivery.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createDeliverySchema,
  getDeliverySchema,
  listDeliveriesSchema,
  updateDeliveryStatusSchema,
  updateDeliveryStopSchema,
} from '../schemas/delivery.schema.js';

export default async function deliveryRoutes(app) {
  app.get('/api/deliveries', protectedRead(app, { schema: listDeliveriesSchema }), deliveryController.list);
  app.get('/api/deliveries/:id', protectedRead(app, { schema: getDeliverySchema }), deliveryController.getById);
  app.post('/api/deliveries', protectedWrite(app, { schema: createDeliverySchema }), deliveryController.create);
  app.patch('/api/deliveries/:id/status', protectedWrite(app, { schema: updateDeliveryStatusSchema }), deliveryController.updateStatus);
  app.patch('/api/deliveries/:id/stops/:stopId', protectedWrite(app, { schema: updateDeliveryStopSchema }), deliveryController.updateStop);
}
