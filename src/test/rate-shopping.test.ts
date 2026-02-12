import { describe, test, expect } from 'bun:test';
import { CarrierRegistry } from '../carriers/registry.ts';
import { RateShoppingService } from '../services/rate-shopping.service.ts';
import type { CarrierProvider, OperationType, OperationMap } from '../carriers/types.ts';
import type { RateRequest, RateQuote } from '../domain/types.ts';
import { CarrierError } from '../domain/errors.ts';

const sampleRequest: RateRequest = {
  origin: {
    street: ['123 Main St'],
    city: 'TIMONIUM',
    state: 'MD',
    postalCode: '21093',
    countryCode: 'US',
  },
  destination: {
    street: ['456 Oak Ave'],
    city: 'Alpharetta',
    state: 'GA',
    postalCode: '30005',
    countryCode: 'US',
  },
  packages: [
    {
      weight: { value: 1, unit: 'LBS' },
      dimensions: { length: 5, width: 5, height: 5, unit: 'IN' },
    },
  ],
};

function createMockProvider(
  name: string,
  quotes: RateQuote[],
  shouldFail = false,
): CarrierProvider {
  return {
    name,
    getOperation<T extends OperationType>(type: T): OperationMap[T] | undefined {
      if (type === 'rate') {
        return {
          async getRates(_request: RateRequest): Promise<RateQuote[]> {
            if (shouldFail) throw new Error(`${name} rate fetch failed`);
            return quotes;
          },
        } as OperationMap[T];
      }
      return undefined;
    },
  };
}

describe('RateShoppingService', () => {
  test('returns sorted rates from a single carrier', async () => {
    const registry = new CarrierRegistry();
    registry.register(
      createMockProvider('ups', [
        {
          carrier: 'ups',
          serviceLevel: 'nextDayAir',
          serviceName: 'UPS Next Day Air',
          totalCharge: 45.20,
          currency: 'USD',
        },
        {
          carrier: 'ups',
          serviceLevel: 'ground',
          serviceName: 'UPS Ground',
          totalCharge: 15.54,
          currency: 'USD',
        },
      ]),
    );

    const service = new RateShoppingService(registry);
    const quotes = await service.getRates('ups', sampleRequest);

    expect(quotes).toHaveLength(2);
    // Sorted by price ascending
    expect(quotes[0]!.totalCharge).toBe(15.54);
    expect(quotes[1]!.totalCharge).toBe(45.20);
  });

  test('throws CarrierError for unknown carrier', async () => {
    const registry = new CarrierRegistry();
    const service = new RateShoppingService(registry);

    expect(service.getRates('fedex', sampleRequest)).rejects.toBeInstanceOf(CarrierError);
  });

  test('shopRates aggregates results from multiple carriers', async () => {
    const registry = new CarrierRegistry();
    registry.register(
      createMockProvider('ups', [
        {
          carrier: 'ups',
          serviceLevel: 'ground',
          serviceName: 'UPS Ground',
          totalCharge: 15.54,
          currency: 'USD',
        },
      ]),
    );
    registry.register(
      createMockProvider('fedex', [
        {
          carrier: 'fedex',
          serviceLevel: 'ground',
          serviceName: 'FedEx Ground',
          totalCharge: 14.99,
          currency: 'USD',
        },
      ]),
    );

    const service = new RateShoppingService(registry);
    const result = await service.shopRates(sampleRequest);

    expect(result.quotes).toHaveLength(2);
    expect(result.errors).toHaveLength(0);
    // Sorted by price: FedEx cheaper
    expect(result.quotes[0]!.carrier).toBe('fedex');
    expect(result.quotes[0]!.totalCharge).toBe(14.99);
  });

  test('shopRates handles partial carrier failures gracefully', async () => {
    const registry = new CarrierRegistry();
    registry.register(
      createMockProvider('ups', [
        {
          carrier: 'ups',
          serviceLevel: 'ground',
          serviceName: 'UPS Ground',
          totalCharge: 15.54,
          currency: 'USD',
        },
      ]),
    );
    registry.register(createMockProvider('fedex', [], true)); // Fails

    const service = new RateShoppingService(registry);
    const result = await service.shopRates(sampleRequest);

    // UPS quotes still returned
    expect(result.quotes).toHaveLength(1);
    expect(result.quotes[0]!.carrier).toBe('ups');

    // FedEx failure captured in errors
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.carrier).toBe('fedex');
    expect(result.errors[0]!.error).toContain('failed');
  });
});
