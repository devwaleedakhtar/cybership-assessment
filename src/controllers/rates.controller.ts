import type { Request, Response, NextFunction } from 'express';
import type { RateShoppingService } from '../services/rate-shopping.service.ts';
import type { RateRequest } from '../domain/types.ts';

/**
 * Rate shopping controller. Handles HTTP-level concerns and delegates
 * to the RateShoppingService for business logic.
 */
export class RatesController {
  constructor(private readonly rateService: RateShoppingService) {}

  /**
   * POST /api/v1/rates
   * Get rates from a specific carrier (default: ups).
   */
  getRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rateRequest = req.body as RateRequest;
      const carrier = (req.query.carrier as string) ?? 'ups';
      const quotes = await this.rateService.getRates(carrier, rateRequest);
      res.json({ success: true, data: { quotes } });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/rates/shop
   * Get rates from all registered carriers.
   */
  shopRates = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rateRequest = req.body as RateRequest;
      const result = await this.rateService.shopRates(rateRequest);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  };
}
