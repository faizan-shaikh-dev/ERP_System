import { productController } from '../controllers/product.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createProductSchema,
  getProductSchema,
  listProductsSchema,
  updateProductSchema,
  updateProductStatusSchema,
} from '../schemas/product.schema.js';

export default async function productRoutes(app) {
  app.get('/api/products', protectedRead(app, { schema: listProductsSchema }), productController.list);
  app.get('/api/products/:id', protectedRead(app, { schema: getProductSchema }), productController.getById);
  app.post('/api/products', protectedWrite(app, { schema: createProductSchema }), productController.create);
  app.patch('/api/products/:id', protectedWrite(app, { schema: updateProductSchema }), productController.update);
  app.patch('/api/products/:id/status', protectedWrite(app, { schema: updateProductStatusSchema }), productController.updateStatus);
}
