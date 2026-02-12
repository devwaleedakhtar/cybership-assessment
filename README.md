# Cybership Carrier Integration Service

A shipping carrier integration service in TypeScript that wraps the UPS Rating API to fetch shipping rates. Designed as a production-grade module with an extensible architecture for adding additional carriers and operations.

## Quick Start

```bash
# Setup (install deps + copy .env)
bun run setup
# Edit .env with your UPS credentials

# Run the development server
bun run dev

# Run tests
bun test
```

## API Endpoints

### `POST /api/v1/rates`

Get a rate quote from a specific carrier (defaults to UPS). If `serviceLevel` is provided, returns a rate for that specific service. If omitted, uses UPS "shop" mode to return all available services.

**Query params:** `?carrier=ups` (optional, defaults to `ups`)

```json
{
  "origin": {
    "street": ["123 Main St"],
    "city": "TIMONIUM",
    "state": "MD",
    "postalCode": "21093",
    "countryCode": "US"
  },
  "destination": {
    "street": ["456 Oak Ave"],
    "city": "Alpharetta",
    "state": "GA",
    "postalCode": "30005",
    "countryCode": "US"
  },
  "packages": [
    {
      "weight": { "value": 1, "unit": "LBS" },
      "dimensions": { "length": 5, "width": 5, "height": 5, "unit": "IN" }
    }
  ],
  "serviceLevel": "ground",
  "shipperAccountNumber": "123456"
}
```

### `POST /api/v1/rates/shop`

Get rates from all registered carriers in parallel. Returns combined quotes sorted by price, plus any per-carrier errors.

### `GET /health`

Health check endpoint. Returns registered carriers.

## Design Decisions

### 1. Strategy + Registry Pattern for Carrier Abstraction

Each carrier implements the `CarrierProvider` interface with a `getOperation(type)` method. Carriers are registered in a `CarrierRegistry` by name. This means:

- **Adding FedEx** = implement `FedExProvider`, register it. Zero changes to UPS code.
- **Adding label purchase** = define a `LabelOperation` interface, add `'label'` to `OperationType`, implement in carriers. Existing rate code untouched.

### 2. Clean Domain Boundary

The caller never sees UPS-specific shapes. Domain types (`Address`, `Package`, `RateRequest`, `RateQuote`) are carrier-agnostic. UPS-specific types live only in `src/carriers/ups/types.ts`, and dedicated mapper functions (`toUPSRateRequest`, `fromUPSRateResponse`) handle the translation.

### 3. OAuth 2.0 Token Lifecycle

`UPSAuthService` manages the client-credentials flow transparently:
- Acquires tokens on first use
- Caches in memory with expiry tracking (60s buffer before actual expiry)
- Auto-refreshes when expired
- Clears cache on 401/403 from the API

### 4. Structured Error Hierarchy

Custom error classes map to specific failure modes:
- `ValidationError` (400) -- Zod parse failures
- `AuthenticationError` (502) -- OAuth failures
- `CarrierApiError` (502) -- carrier returned an error response
- `RateLimitError` (429) -- carrier rate limiting
- `NetworkError` (502) -- timeouts, connection failures

The global error handler middleware maps each to appropriate HTTP status + structured JSON.

### 5. Runtime Validation

Zod 4 schemas validate all incoming request bodies before any processing. Invalid input is rejected with detailed field-level error messages.

## Project Structure

```
src/
  index.ts                          # Express app entry point
  config.ts                         # Zod-validated environment config

  domain/
    types.ts                        # Carrier-agnostic domain models
    errors.ts                       # Structured error hierarchy

  carriers/
    types.ts                        # CarrierProvider, RateOperation interfaces
    registry.ts                     # Carrier registry
    ups/
      index.ts                      # UPS provider assembly
      auth.ts                       # OAuth 2.0 token manager
      client.ts                     # HTTP client with error classification
      rate.service.ts               # UPS rating implementation
      types.ts                      # UPS API request/response types
      mappers.ts                    # Domain <-> UPS transformers

  services/
    rate-shopping.service.ts        # Rate fetching orchestration

  controllers/
    rates.controller.ts             # HTTP request handlers

  routes/
    rates.routes.ts                 # Express route definitions

  requests/
    rate-request.schema.ts          # Zod validation schemas

  middlewares/
    error-handler.ts                # Global error handler
    validate.ts                     # Zod validation middleware

  test/
    fixtures/                       # Stubbed UPS API responses
    ups-auth.test.ts                # Token lifecycle tests
    ups-rate-service.test.ts        # Rate service integration tests
    ups-mappers.test.ts             # Mapper unit tests
    rate-shopping.test.ts           # Service orchestration tests
    rates-api.test.ts               # End-to-end API tests
```

## Testing

All 36 tests run with `bun test` and complete in under 100ms. Tests stub the global `fetch` to inject realistic UPS API payloads derived from the official Postman collection.

**Test coverage includes:**
- Token acquisition, caching, reuse, and expiry refresh
- Request payload construction from domain models
- Response parsing and normalization
- Error handling: 4xx, 5xx, malformed JSON, network timeouts, rate limiting
- Multi-carrier rate shopping with partial failure tolerance
- Full API endpoint lifecycle (validation, service, response)

## Improvements Given More Time

- **Retry with exponential backoff** -- Add configurable retry policy to `UPSClient` for transient failures
- **Request/response logging** -- Structured logging middleware with correlation IDs
- **Rate caching** -- Cache identical rate requests for a configurable TTL to reduce API calls
- **Additional carriers** -- FedEx, USPS, DHL implementations to prove the extensibility pattern
- **Additional operations** -- Label purchase, tracking, address validation
- **OpenAPI spec** -- Auto-generate from Zod schemas for API documentation
- **Circuit breaker** -- Protect against cascading failures when a carrier API is down
- **Metrics** -- Track request latency, error rates, cache hit ratios per carrier

## Environment Variables

See [`.env.example`](.env.example) for required configuration:

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `UPS_CLIENT_ID` | Yes | -- | UPS OAuth client ID |
| `UPS_CLIENT_SECRET` | Yes | -- | UPS OAuth client secret |
| `UPS_ACCOUNT_NUMBER` | Yes | -- | UPS shipper account number |
| `UPS_BASE_URL` | No | `https://wwwcie.ups.com` | UPS API base URL |
| `PORT` | No | `3000` | Server port |
