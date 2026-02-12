import type { RateRequest, RateQuote } from '../domain/types.ts';

/**
 * Operation types that a carrier can support.
 * Extend this union as new operations are added (e.g. 'label', 'track', 'validate-address').
 */
export type OperationType = 'rate';

/**
 * A rate operation fetches shipping quotes for a given request.
 */
export interface RateOperation {
  getRates(request: RateRequest): Promise<RateQuote[]>;
}

/**
 * Map from operation type to its interface.
 * Extend this as new operation types are added.
 */
export interface OperationMap {
  rate: RateOperation;
}

/**
 * A carrier provider exposes named operations.
 * To add FedEx: implement CarrierProvider, register it in the CarrierRegistry.
 */
export interface CarrierProvider {
  /** Unique carrier identifier, e.g. "ups", "fedex" */
  readonly name: string;

  /**
   * Get a specific operation handler.
   * Returns undefined if the carrier doesn't support the requested operation.
   */
  getOperation<T extends OperationType>(type: T): OperationMap[T] | undefined;
}
