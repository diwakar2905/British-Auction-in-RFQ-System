import { Router } from 'express';
import { RFQController } from '../controllers/rfqController.js';

export const rfqRouter = Router();

rfqRouter.get('/rfqs', RFQController.list);
rfqRouter.post('/rfqs', RFQController.create);
rfqRouter.get('/rfqs/:id', RFQController.getById);
rfqRouter.post('/rfqs/:id/quotes', RFQController.submitQuote);
rfqRouter.post('/rfqs/:id/simulate-timer', RFQController.setCloseTime);
rfqRouter.post('/seed', RFQController.seedDemo);
