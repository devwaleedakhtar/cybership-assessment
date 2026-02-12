import type { CarrierRegistry } from '../carriers/registry.ts';
import type { RateRequest, RateQuote } from '../domain/types.ts';
import { CarrierError } from '../domain/errors.ts';

/**
 * Orchestrates rate fetching across one or more carriers.
 * The caller provides a carrier-agnostic RateRequest and gets back
 * normalized RateQuote[] sorted by price.
 */
export class RateShoppingService {
  constructor(private readonly registry: CarrierRegistry) {}

  /**
   * Get rates from a specific carrier.
   * @param carrierName - e.g. "ups"
   * @param request - carrier-agnostic rate request
   */
  async getRates(
    carrierName: string,
    request: RateRequest,
  ): Promise<RateQuote[]> {
    const operation = this.registry.getOperation(carrierName, 'rate');
    if (!operation) {
      throw new CarrierError(
        `Carrier "${carrierName}" not found or does not support rate operations`,
        { code: 'CARRIER_NOT_FOUND', statusCode: 400 },
      );
    }
    const quotes = await operation.getRates(request);
    return quotes.sort((a, b) => a.totalCharge - b.totalCharge);
  }

  /**
   * Get rates from all registered carriers (rate shopping).
   * Collects results in parallel; individual carrier failures are returned as errors
   * but don't prevent other carriers from returning.
   */
  async shopRates(
    request: RateRequest,
  ): Promise<{ quotes: RateQuote[]; errors: Array<{ carrier: string; error: string }> }> {
    const carriers = this.registry.listCarriers();

    const results = await Promise.allSettled(
      carriers.map(async (name) => {
        const operation = this.registry.getOperation(name, 'rate');
        if (!operation) return [];
        return operation.getRates(request);
      }),
    );

    const quotes: RateQuote[] = [];
    const errors: Array<{ carrier: string; error: string }> = [];

    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        quotes.push(...result.value);
      } else {
        errors.push({
          carrier: carriers[index]!,
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    });

    return { quotes: quotes.sort((a, b) => a.totalCharge - b.totalCharge), errors };
  }
}
