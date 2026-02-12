import { describe, test, expect } from 'bun:test';
import { toUPSRateRequest, fromUPSRateResponse } from '../carriers/ups/mappers.ts';
import type { RateRequest } from '../domain/types.ts';
import type { UPSRateResponsePayload } from '../carriers/ups/types.ts';
import rateSuccessFixture from './fixtures/ups-rate-success.json';
import shopSuccessFixture from './fixtures/ups-rate-shop-success.json';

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
  serviceLevel: 'ground',
  shipperAccountNumber: '123456',
  shipperName: 'TestShipper',
};

describe('toUPSRateRequest', () => {
  test('builds correct UPS payload from domain request', () => {
    const { payload, requestOption } = toUPSRateRequest(sampleRequest, 'rate');

    expect(requestOption).toBe('rate');

    const shipment = payload.RateRequest.Shipment;

    // Shipper
    expect(shipment.Shipper.Name).toBe('TestShipper');
    expect(shipment.Shipper.ShipperNumber).toBe('123456');
    expect(shipment.Shipper.Address.City).toBe('TIMONIUM');
    expect(shipment.Shipper.Address.StateProvinceCode).toBe('MD');
    expect(shipment.Shipper.Address.PostalCode).toBe('21093');
    expect(shipment.Shipper.Address.CountryCode).toBe('US');

    // ShipTo
    expect(shipment.ShipTo.Address.City).toBe('Alpharetta');
    expect(shipment.ShipTo.Address.PostalCode).toBe('30005');

    // ShipFrom mirrors origin
    expect(shipment.ShipFrom.Address.City).toBe('TIMONIUM');

    // Service code for "ground"
    expect(shipment.Service?.Code).toBe('03');

    // Payment details
    expect(shipment.PaymentDetails?.ShipmentCharge.BillShipper.AccountNumber).toBe('123456');

    // Package
    const pkg = shipment.Package;
    expect(Array.isArray(pkg)).toBe(false); // single package, not array
    if (!Array.isArray(pkg)) {
      expect(pkg.PackageWeight.Weight).toBe('1');
      expect(pkg.PackageWeight.UnitOfMeasurement.Code).toBe('LBS');
      expect(pkg.Dimensions.Length).toBe('5');
      expect(pkg.Dimensions.UnitOfMeasurement.Code).toBe('IN');
    }
  });

  test('uses "shop" request option when no service level', () => {
    const noServiceRequest: RateRequest = {
      ...sampleRequest,
      serviceLevel: undefined,
    };
    const { payload, requestOption } = toUPSRateRequest(noServiceRequest, 'shop');

    expect(requestOption).toBe('shop');
    expect(payload.RateRequest.Shipment.Service).toBeUndefined();
  });

  test('handles multi-piece shipments', () => {
    const multiPiece: RateRequest = {
      ...sampleRequest,
      packages: [
        { weight: { value: 1, unit: 'LBS' }, dimensions: { length: 5, width: 5, height: 5, unit: 'IN' } },
        { weight: { value: 2, unit: 'LBS' }, dimensions: { length: 4, width: 4, height: 4, unit: 'IN' } },
      ],
    };
    const { payload } = toUPSRateRequest(multiPiece);

    expect(Array.isArray(payload.RateRequest.Shipment.Package)).toBe(true);
    const packages = payload.RateRequest.Shipment.Package as Array<unknown>;
    expect(packages).toHaveLength(2);
    expect(payload.RateRequest.Shipment.NumOfPieces).toBe('2');
  });

  test('sets residential indicator when address is residential', () => {
    const residential: RateRequest = {
      ...sampleRequest,
      destination: { ...sampleRequest.destination, residential: true },
    };
    const { payload } = toUPSRateRequest(residential);

    expect(
      payload.RateRequest.Shipment.ShipTo.Address.ResidentialAddressIndicator,
    ).toBe('Y');
  });
});

describe('fromUPSRateResponse', () => {
  test('parses single rated shipment response', () => {
    const quotes = fromUPSRateResponse(rateSuccessFixture as UPSRateResponsePayload);

    expect(quotes).toHaveLength(1);

    const quote = quotes[0]!;
    expect(quote.carrier).toBe('ups');
    expect(quote.serviceLevel).toBe('ground');
    expect(quote.serviceName).toBe('UPS Ground');
    expect(quote.totalCharge).toBe(15.54);
    expect(quote.currency).toBe('USD');
    expect(quote.billingWeight).toEqual({ value: 7.0, unit: 'LBS' });
    expect(quote.alerts).toHaveLength(2);
    expect(quote.alerts![0]!.code).toBe('110971');
  });

  test('parses multi-service shop response', () => {
    const quotes = fromUPSRateResponse(shopSuccessFixture as UPSRateResponsePayload);

    expect(quotes).toHaveLength(3);

    // Check service codes are mapped correctly
    const serviceLevels = quotes.map((q) => q.serviceLevel);
    expect(serviceLevels).toContain('ground');
    expect(serviceLevels).toContain('secondDayAir');
    expect(serviceLevels).toContain('nextDayAir');

    // Check amounts
    const groundQuote = quotes.find((q) => q.serviceLevel === 'ground')!;
    expect(groundQuote.totalCharge).toBe(15.54);

    const nextDayQuote = quotes.find((q) => q.serviceLevel === 'nextDayAir')!;
    expect(nextDayQuote.totalCharge).toBe(45.20);
  });

  test('falls back to ground for unknown service codes', () => {
    const unknownService: UPSRateResponsePayload = {
      RateResponse: {
        Response: {
          ResponseStatus: { Code: '1', Description: 'Success' },
        },
        RatedShipment: {
          Service: { Code: '99', Description: 'Unknown Service' },
          TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '10.00' },
          TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '10.00' },
          ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
        },
      },
    };

    const quotes = fromUPSRateResponse(unknownService);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]!.serviceLevel).toBe('ground');
    expect(quotes[0]!.serviceName).toBe('Unknown Service');
  });

  test('parses transit days from TimeInTransit', () => {
    const withTransit: UPSRateResponsePayload = {
      RateResponse: {
        Response: {
          ResponseStatus: { Code: '1', Description: 'Success' },
        },
        RatedShipment: {
          Service: { Code: '03', Description: 'Ground' },
          TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '15.54' },
          TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '15.54' },
          ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
          TimeInTransit: {
            ServiceSummary: {
              EstimatedArrival: {
                BusinessDaysInTransit: '3',
              },
            },
          },
        },
      },
    };

    const quotes = fromUPSRateResponse(withTransit);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]!.transitDays).toBe(3);
  });

  test('returns empty array when RatedShipment is absent', () => {
    const noRates = {
      RateResponse: {
        Response: {
          ResponseStatus: { Code: '1', Description: 'Success' },
        },
      },
    } as unknown as UPSRateResponsePayload;

    const quotes = fromUPSRateResponse(noRates);
    expect(quotes).toHaveLength(0);
  });

  test('prefers negotiated rates when available', () => {
    const withNegotiated: UPSRateResponsePayload = {
      RateResponse: {
        Response: {
          ResponseStatus: { Code: '1', Description: 'Success' },
        },
        RatedShipment: {
          Service: { Code: '03', Description: 'Ground' },
          TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '20.00' },
          TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '20.00' },
          ServiceOptionsCharges: { CurrencyCode: 'USD', MonetaryValue: '0.00' },
          NegotiatedRateCharges: {
            TotalCharge: { CurrencyCode: 'USD', MonetaryValue: '16.50' },
          },
        },
      },
    };

    const quotes = fromUPSRateResponse(withNegotiated);
    expect(quotes[0]!.totalCharge).toBe(16.50);
  });
});
