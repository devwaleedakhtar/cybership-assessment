import type { RateOperation } from '../types.ts';
import type { RateRequest, RateQuote } from '../../domain/types.ts';
import type { UPSRateResponsePayload } from './types.ts';
import type { UPSClient } from './client.ts';
import { CarrierApiError } from '../../domain/errors.ts';
import { toUPSRateRequest, fromUPSRateResponse } from './mappers.ts';

const UPS_RATING_API_VERSION = 'v2403';

/**
 * UPS Rating operation. Implements the carrier-agnostic RateOperation interface.
 * Fetches rates from the UPS Rating API and normalizes the response.
 */
export class UPSRateService implements RateOperation {
  constructor(private readonly client: UPSClient) {}

  async getRates(request: RateRequest): Promise<RateQuote[]> {
    // Determine request mode: "shop" returns all services, "rate" returns single
    const mode = request.serviceLevel ? 'rate' : 'shop';
    const { payload, requestOption } = toUPSRateRequest(request, mode);

    const path = `/api/rating/${UPS_RATING_API_VERSION}/${requestOption}`;

    const response = await this.client.post<UPSRateResponsePayload>(path, payload);

    // UPS can return 200 with an application-level error in the body
    const statusCode = response.RateResponse?.Response?.ResponseStatus?.Code;
    if (statusCode && statusCode !== '1') {
      throw new CarrierApiError(
        `UPS Rating API returned failure status: ${response.RateResponse.Response.ResponseStatus.Description}`,
        {
          carrier: 'ups',
          statusCode: 200,
          details: response.RateResponse.Response,
        },
      );
    }

    return fromUPSRateResponse(response);
  }
}
