import express from 'express';
import { getConfig } from './config.ts';
import { CarrierRegistry } from './carriers/registry.ts';
import { UPSProvider } from './carriers/ups/index.ts';
import { RateShoppingService } from './services/rate-shopping.service.ts';
import { RatesController } from './controllers/rates.controller.ts';
import { createRatesRouter } from './routes/rates.routes.ts';
import { errorHandler } from './middlewares/error-handler.ts';

// ─── Bootstrap ───

const config = getConfig();
const app = express();

app.use(express.json());

// ─── Carrier Registry ───

const registry = new CarrierRegistry();

registry.register(
  new UPSProvider({
    baseUrl: config.UPS_BASE_URL,
    clientId: config.UPS_CLIENT_ID,
    clientSecret: config.UPS_CLIENT_SECRET,
    accountNumber: config.UPS_ACCOUNT_NUMBER,
  }),
);

// ─── Services & Controllers ───

const rateService = new RateShoppingService(registry);
const ratesController = new RatesController(rateService);

// ─── Routes ───

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', carriers: registry.listCarriers() });
});

app.use('/api/v1/rates', createRatesRouter(ratesController));

// ─── Error Handling ───

app.use(errorHandler);

// ─── Start Server ───

const port = config.PORT;
app.listen(port, () => {
  console.log(`Cybership Carrier Service → http://localhost:${port}`);
  console.log(`Registered carriers: ${registry.listCarriers().join(', ')}`);
});

export { app, registry };
