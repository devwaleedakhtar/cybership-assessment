/**
 * UPS Rating API raw request/response types.
 * These mirror the exact JSON shapes from the UPS API (Postman collection v2403).
 * NEVER expose these outside the UPS carrier module -- use domain types + mappers.
 */

// ─── Request Types ───

export interface UPSRateRequestPayload {
  RateRequest: {
    Request: {
      TransactionReference: {
        CustomerContext: string;
        TransactionIdentifier: string;
      };
    };
    Shipment: UPSShipment;
  };
}

export interface UPSShipment {
  Shipper: {
    Name: string;
    ShipperNumber?: string;
    Address: UPSAddress;
  };
  ShipTo: {
    Name: string;
    Address: UPSAddress;
  };
  ShipFrom: {
    Name: string;
    Address: UPSAddress;
  };
  PaymentDetails?: {
    ShipmentCharge: {
      Type: string;
      BillShipper: {
        AccountNumber: string;
      };
    };
  };
  Service?: {
    Code: string;
    Description: string;
  };
  NumOfPieces?: string;
  ShipmentTotalWeight?: {
    UnitOfMeasurement: UPSUnitOfMeasurement;
    Weight: string;
  };
  Package: UPSPackage | UPSPackage[];
  ShipmentRatingOptions?: {
    NegotiatedRatesIndicator?: string;
    TPFCNegotiatedRatesIndicator?: string;
  };
}

export interface UPSAddress {
  AddressLine: string | string[];
  City: string;
  StateProvinceCode: string;
  PostalCode: string;
  CountryCode: string;
  ResidentialAddressIndicator?: string;
}

export interface UPSPackage {
  PackagingType: {
    Code: string;
    Description: string;
  };
  Dimensions: {
    UnitOfMeasurement: UPSUnitOfMeasurement;
    Length: string;
    Width: string;
    Height: string;
  };
  PackageWeight: {
    UnitOfMeasurement: UPSUnitOfMeasurement;
    Weight: string;
  };
  SimpleRate?: {
    Description: string;
    Code: string;
  };
}

export interface UPSUnitOfMeasurement {
  Code: string;
  Description?: string;
}

// ─── Response Types ───

export interface UPSRateResponsePayload {
  RateResponse: {
    Response: {
      ResponseStatus: {
        Code: string;
        Description: string;
      };
      Alert?: UPSAlert | UPSAlert[];
      TransactionReference?: {
        CustomerContext: string;
        TransactionIdentifier: string;
      };
    };
    RatedShipment: UPSRatedShipment | UPSRatedShipment[];
  };
}

export interface UPSRatedShipment {
  Service: {
    Code: string;
    Description?: string;
  };
  TotalCharges: UPSMonetaryValue;
  TransportationCharges: UPSMonetaryValue;
  ServiceOptionsCharges: UPSMonetaryValue;
  BaseServiceCharge?: UPSMonetaryValue;
  BillingWeight?: {
    UnitOfMeasurement: UPSUnitOfMeasurement;
    Weight: string;
  };
  RatedPackage?: UPSRatedPackage | UPSRatedPackage[];
  RatedShipmentAlert?: UPSAlert | UPSAlert[];
  NegotiatedRateCharges?: {
    TotalCharge: UPSMonetaryValue;
  };
  TimeInTransit?: {
    ServiceSummary?: {
      EstimatedArrival?: {
        BusinessDaysInTransit?: string;
      };
    };
  };
}

export interface UPSRatedPackage {
  BaseServiceCharge: UPSMonetaryValue;
  TransportationCharges: UPSMonetaryValue;
  ServiceOptionsCharges: UPSMonetaryValue;
  TotalCharges: UPSMonetaryValue;
  Weight: string;
  BillingWeight?: {
    UnitOfMeasurement: UPSUnitOfMeasurement;
    Weight: string;
  };
  ItemizedCharges?: UPSItemizedCharge | UPSItemizedCharge[];
}

export interface UPSMonetaryValue {
  CurrencyCode: string;
  MonetaryValue: string;
}

export interface UPSAlert {
  Code: string;
  Description: string;
}

export interface UPSItemizedCharge {
  Code: string;
  CurrencyCode: string;
  MonetaryValue: string;
  SubType?: string;
}

// ─── Error Response ───

export interface UPSErrorResponsePayload {
  response?: {
    errors?: Array<{
      code: string;
      message: string;
    }>;
  };
}

// ─── OAuth Types ───

export interface UPSOAuthTokenResponse {
  access_token: string;
  token_type: string;
  issued_at: string;
  client_id: string;
  expires_in: string;
  status: string;
}
