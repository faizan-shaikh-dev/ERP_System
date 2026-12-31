import { invoiceController } from '../controllers/invoice.controller.js';
import { protectedRead, protectedWrite } from '../middlewares/rate-limit.middleware.js';
import {
  createInvoiceSchema,
  getInvoiceSchema,
  listInvoicesSchema,
  postInvoiceSchema,
  voidInvoiceSchema,
} from '../schemas/invoice.schema.js';

export default async function invoiceRoutes(app) {
  app.get('/api/invoices', protectedRead(app, { schema: listInvoicesSchema }), invoiceController.list);
  app.get('/api/invoices/:id', protectedRead(app, { schema: getInvoiceSchema }), invoiceController.getById);
  app.post('/api/invoices', protectedWrite(app, { schema: createInvoiceSchema }), invoiceController.create);
  app.post('/api/invoices/:id/post', protectedWrite(app, { schema: postInvoiceSchema }), invoiceController.post);
  app.post('/api/invoices/:id/void', protectedWrite(app, { schema: voidInvoiceSchema }), invoiceController.void);
}
