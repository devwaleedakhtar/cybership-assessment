/**
 * Carrier-agnostic domain models.
 * These types form the boundary between callers and carrier implementations.
 * Callers never see UPS/FedEx/etc. specific shapes.
 */

/** Normalized service level identifiers across all carriers */
export type ServiceLevel =
  | 'ground'
  | 'nextDayAir'
  | 'nextDayAirSaver'
  | 'nextDayAirEarlyAm'
  | 'secondDayAir'
  | 'secondDayAirAm'
  | 'threeDaySelect'
  | 'worldwideExpress'
  | 'worldwideExpressPlus'
  | 'worldwideExpedited'
  | 'worldwideExpressSaver'
  | 'worldwideEconomyDDP'
  | 'worldwideEconomyDDU'
  | 'standard';

export type WeightUnit = 'LBS' | 'KGS';
export type DimensionUnit = 'IN' | 'CM';

export interface Address {
  street: string[];
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  residential?: boolean;
}

export interface Weight {
  value: number;
  unit: WeightUnit;
}

export interface Dimensions {
  length: number;
  width: number;
  height: number;
  unit: DimensionUnit;
}

export interface Package {
  weight: Weight;
  dimensions: Dimensions;
  /** Optional packaging type code (carrier-specific, e.g. "02" for UPS Customer Supplied) */
  packagingType?: string;
}

export interface RateRequest {
  origin: Address;
  destination: Address;
  packages: Package[];
  /** If omitted, "shop" mode returns rates for all available services */
  serviceLevel?: ServiceLevel;
  /** Shipper account number -- required for account-specific rates */
  shipperAccountNumber?: string;
  /** Shipper name */
  shipperName?: string;
}

export interface RateQuote {
  carrier: string;
  serviceLevel: ServiceLevel;
  serviceName: string;
  totalCharge: number;
  currency: string;
  transitDays?: number;
  billingWeight?: Weight;
  alerts?: Array<{ code: string; message: string }>;
}
