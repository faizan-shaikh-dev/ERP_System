import { reportController } from '../controllers/report.controller.js';
import { protectedRead } from '../middlewares/rate-limit.middleware.js';
import {
  balancesReportSchema,
  customerStatementSchema,
  deliverySheetReportSchema,
  paidBillsReportSchema,
} from '../schemas/report.schema.js';

export default async function reportRoutes(app) {
  app.get('/api/reports/balances', protectedRead(app, { schema: balancesReportSchema }), reportController.balances);
  app.get('/api/reports/customer-statement', protectedRead(app, { schema: customerStatementSchema }), reportController.customerStatement);
  app.get('/api/reports/paid-bills', protectedRead(app, { schema: paidBillsReportSchema }), reportController.paidBills);
  app.get('/api/reports/delivery-sheet', protectedRead(app, { schema: deliverySheetReportSchema }), reportController.deliverySheet);
}
