import { distributorController } from '../controllers/distributor.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createDistributorSchema,
  getDistributorSchema,
  listDistributorsSchema,
  updateDistributorSchema,
  updateDistributorStatusSchema,
} from '../schemas/distributor.schema.js';

export default async function distributorRoutes(app) {
  app.get('/api/distributors', protectedRead(app, { schema: listDistributorsSchema }), distributorController.list);
  app.get('/api/distributors/:id', protectedRead(app, { schema: getDistributorSchema }), distributorController.getById);
  app.post('/api/distributors', protectedWrite(app, { schema: createDistributorSchema }), distributorController.create);
  app.patch('/api/distributors/:id', protectedWrite(app, { schema: updateDistributorSchema }), distributorController.update);
  app.patch('/api/distributors/:id/status', protectedWrite(app, { schema: updateDistributorStatusSchema }), distributorController.updateStatus);
}
