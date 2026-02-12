import type { CarrierProvider, OperationType, OperationMap } from '../types.ts';
import { UPSAuthService, type UPSAuthConfig } from './auth.ts';
import { UPSClient, type UPSClientConfig } from './client.ts';
import { UPSRateService } from './rate.service.ts';

export interface UPSProviderConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  accountNumber: string;
  timeoutMs?: number;
}

/**
 * UPS carrier provider. Assembles auth, client, and service layers.
 * Register this with the CarrierRegistry to enable UPS operations.
 */
export class UPSProvider implements CarrierProvider {
  readonly name = 'ups';
  private readonly rateService: UPSRateService;

  constructor(config: UPSProviderConfig) {
    const authConfig: UPSAuthConfig = {
      baseUrl: config.baseUrl,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    };

    const auth = new UPSAuthService(authConfig);

    const clientConfig: UPSClientConfig = {
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
    };

    const client = new UPSClient(clientConfig, auth);
    this.rateService = new UPSRateService(client);
  }

  getOperation<T extends OperationType>(type: T): OperationMap[T] | undefined {
    if (type === 'rate') {
      return this.rateService as OperationMap[T];
    }
    return undefined;
  }
}
