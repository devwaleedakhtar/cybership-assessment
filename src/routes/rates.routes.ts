import { Router } from 'express';
import type { RatesController } from '../controllers/rates.controller.ts';
import { validate } from '../middlewares/validate.ts';
import { rateRequestSchema } from '../requests/rate-request.schema.ts';

/**
 * Create rate shopping routes.
 * Routes only define endpoints and attach middleware + controller methods.
 */
export function createRatesRouter(controller: RatesController): Router {
  const router = Router();

  router.post('/', validate(rateRequestSchema), controller.getRate);
  router.post('/shop', validate(rateRequestSchema), controller.shopRates);

  return router;
}
