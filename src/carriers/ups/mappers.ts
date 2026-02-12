import type {
  RateRequest,
  RateQuote,
  ServiceLevel,
  Address,
  Package,
  WeightUnit,
} from '../../domain/types.ts';
import type {
  UPSRateRequestPayload,
  UPSRateResponsePayload,
  UPSRatedShipment,
  UPSAddress,
  UPSPackage,
  UPSAlert,
} from './types.ts';

// ─── Service Code Mapping ───

const UPS_SERVICE_CODE_TO_LEVEL: Record<string, ServiceLevel> = {
  '01': 'nextDayAir',
  '02': 'secondDayAir',
  '03': 'ground',
  '07': 'worldwideExpress',
  '08': 'worldwideExpedited',
  '11': 'standard',
  '12': 'threeDaySelect',
  '13': 'nextDayAirSaver',
  '14': 'nextDayAirEarlyAm',
  '54': 'worldwideExpressPlus',
  '59': 'secondDayAirAm',
  '65': 'worldwideExpressSaver',
  '072': 'worldwideEconomyDDP',
  '071': 'worldwideEconomyDDU',
};

const SERVICE_LEVEL_TO_UPS_CODE: Record<string, string> = {
  nextDayAir: '01',
  secondDayAir: '02',
  ground: '03',
  worldwideExpress: '07',
  worldwideExpedited: '08',
  standard: '11',
  threeDaySelect: '12',
  nextDayAirSaver: '13',
  nextDayAirEarlyAm: '14',
  worldwideExpressPlus: '54',
  secondDayAirAm: '59',
  worldwideExpressSaver: '65',
  worldwideEconomyDDP: '072',
  worldwideEconomyDDU: '071',
};

const UPS_SERVICE_NAMES: Record<string, string> = {
  '01': 'UPS Next Day Air',
  '02': 'UPS 2nd Day Air',
  '03': 'UPS Ground',
  '07': 'UPS Worldwide Express',
  '08': 'UPS Worldwide Expedited',
  '11': 'UPS Standard',
  '12': 'UPS 3 Day Select',
  '13': 'UPS Next Day Air Saver',
  '14': 'UPS Next Day Air Early A.M.',
  '54': 'UPS Worldwide Express Plus',
  '59': 'UPS 2nd Day Air A.M.',
  '65': 'UPS Worldwide Express Saver',
  '072': 'UPS Worldwide Economy DDP',
  '071': 'UPS Worldwide Economy DDU',
};

// ─── Domain -> UPS ───

/**
 * Transform a domain RateRequest into the UPS API request payload.
 * @param requestOption - "rate" for single service, "shop" for all services
 */
export function toUPSRateRequest(
  request: RateRequest,
  requestOption: 'rate' | 'shop' = 'rate',
): { payload: UPSRateRequestPayload; requestOption: string } {
  const upsPackages = request.packages.map(mapPackageToUPS);

  const shipment: UPSRateRequestPayload['RateRequest']['Shipment'] = {
    Shipper: {
      Name: request.shipperName ?? 'Shipper',
      ...(request.shipperAccountNumber && {
        ShipperNumber: request.shipperAccountNumber,
      }),
      Address: mapAddressToUPS(request.origin),
    },
    ShipTo: {
      Name: 'Recipient',
      Address: mapAddressToUPS(request.destination),
    },
    ShipFrom: {
      Name: request.shipperName ?? 'Shipper',
      Address: mapAddressToUPS(request.origin),
    },
    Package: upsPackages.length === 1 ? upsPackages[0]! : upsPackages,
  };

  // Add payment details if account number is provided
  if (request.shipperAccountNumber) {
    shipment.PaymentDetails = {
      ShipmentCharge: {
        Type: '01',
        BillShipper: {
          AccountNumber: request.shipperAccountNumber,
        },
      },
    };
  }

  // Add service code if a specific service level was requested
  if (request.serviceLevel) {
    const code = SERVICE_LEVEL_TO_UPS_CODE[request.serviceLevel];
    if (code) {
      shipment.Service = {
        Code: code,
        Description: UPS_SERVICE_NAMES[code] ?? request.serviceLevel,
      };
    }
  }

  // Set NumOfPieces for multi-piece shipments
  if (request.packages.length > 1) {
    shipment.NumOfPieces = String(request.packages.length);
  }

  const payload: UPSRateRequestPayload = {
    RateRequest: {
      Request: {
        TransactionReference: {
          CustomerContext: 'cybership-rate-request',
          TransactionIdentifier: crypto.randomUUID(),
        },
      },
      Shipment: shipment,
    },
  };

  return { payload, requestOption };
}

function mapAddressToUPS(address: Address): UPSAddress {
  const upsAddress: UPSAddress = {
    AddressLine: address.street,
    City: address.city,
    StateProvinceCode: address.state,
    PostalCode: address.postalCode,
    CountryCode: address.countryCode,
  };
  if (address.residential) {
    upsAddress.ResidentialAddressIndicator = 'Y';
  }
  return upsAddress;
}

function mapPackageToUPS(pkg: Package): UPSPackage {
  return {
    PackagingType: {
      Code: pkg.packagingType ?? '02', // Default: Customer Supplied Package
      Description: 'Package',
    },
    Dimensions: {
      UnitOfMeasurement: {
        Code: pkg.dimensions.unit,
        Description: pkg.dimensions.unit === 'IN' ? 'Inches' : 'Centimeters',
      },
      Length: String(pkg.dimensions.length),
      Width: String(pkg.dimensions.width),
      Height: String(pkg.dimensions.height),
    },
    PackageWeight: {
      UnitOfMeasurement: {
        Code: pkg.weight.unit,
        Description: pkg.weight.unit === 'LBS' ? 'Pounds' : 'Kilograms',
      },
      Weight: String(pkg.weight.value),
    },
  };
}

// ─── UPS -> Domain ───

/**
 * Transform a UPS Rate Response into normalized RateQuote[].
 * Handles both single and array RatedShipment responses.
 */
export function fromUPSRateResponse(
  response: UPSRateResponsePayload,
): RateQuote[] {
  const rated = response.RateResponse?.RatedShipment;
  if (!rated) return [];

  const shipments: UPSRatedShipment[] = Array.isArray(rated)
    ? rated
    : [rated];

  return shipments.map(mapRatedShipmentToQuote);
}

function mapRatedShipmentToQuote(shipment: UPSRatedShipment): RateQuote {
  const serviceCode = shipment.Service.Code;
  const serviceLevel: ServiceLevel =
    UPS_SERVICE_CODE_TO_LEVEL[serviceCode] ?? 'ground';

  const quote: RateQuote = {
    carrier: 'ups',
    serviceLevel,
    serviceName:
      UPS_SERVICE_NAMES[serviceCode] ??
      shipment.Service.Description ??
      serviceCode,
    totalCharge: parseFloat(shipment.TotalCharges.MonetaryValue),
    currency: shipment.TotalCharges.CurrencyCode,
  };

  // Add billing weight if available
  if (shipment.BillingWeight) {
    quote.billingWeight = {
      value: parseFloat(shipment.BillingWeight.Weight),
      unit: shipment.BillingWeight.UnitOfMeasurement.Code as WeightUnit,
    };
  }

  // Add transit days if available
  if (
    shipment.TimeInTransit?.ServiceSummary?.EstimatedArrival
      ?.BusinessDaysInTransit
  ) {
    quote.transitDays = parseInt(
      shipment.TimeInTransit.ServiceSummary.EstimatedArrival
        .BusinessDaysInTransit,
      10,
    );
  }

  // Add alerts
  if (shipment.RatedShipmentAlert) {
    const alerts = normalizeToArray(shipment.RatedShipmentAlert);
    quote.alerts = alerts.map((a) => ({ code: a.Code, message: a.Description }));
  }

  // Prefer negotiated rates if available
  if (shipment.NegotiatedRateCharges) {
    quote.totalCharge = parseFloat(
      shipment.NegotiatedRateCharges.TotalCharge.MonetaryValue,
    );
    quote.currency = shipment.NegotiatedRateCharges.TotalCharge.CurrencyCode;
  }

  return quote;
}

function normalizeToArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}
