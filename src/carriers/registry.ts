import type { CarrierProvider, OperationType, OperationMap } from './types.ts';

/**
 * Central registry for carrier providers.
 * Services look up carriers by name; new carriers are added by registering them.
 */
export class CarrierRegistry {
  private providers = new Map<string, CarrierProvider>();

  /** Register a carrier provider. Overwrites if name already exists. */
  register(provider: CarrierProvider): void {
    this.providers.set(provider.name, provider);
  }

  /** Get a carrier provider by name. Returns undefined if not found. */
  getCarrier(name: string): CarrierProvider | undefined {
    return this.providers.get(name);
  }

  /** Get a specific operation from a specific carrier. */
  getOperation<T extends OperationType>(
    carrierName: string,
    operationType: T,
  ): OperationMap[T] | undefined {
    const carrier = this.providers.get(carrierName);
    if (!carrier) return undefined;
    return carrier.getOperation(operationType);
  }

  /** List all registered carrier names. */
  listCarriers(): string[] {
    return Array.from(this.providers.keys());
  }
}
