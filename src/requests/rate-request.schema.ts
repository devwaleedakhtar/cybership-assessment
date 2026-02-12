import { z } from 'zod/v4';

const addressSchema = z.object({
  street: z.array(z.string().min(1)).min(1).max(3),
  city: z.string().min(1),
  state: z.string().min(1).max(5),
  postalCode: z.string().min(1),
  countryCode: z.string().length(2),
  residential: z.boolean().optional(),
});

const weightSchema = z.object({
  value: z.number().positive(),
  unit: z.enum(['LBS', 'KGS']),
});

const dimensionsSchema = z.object({
  length: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  unit: z.enum(['IN', 'CM']),
});

const packageSchema = z.object({
  weight: weightSchema,
  dimensions: dimensionsSchema,
  packagingType: z.string().optional(),
});

export const serviceLevelSchema = z.enum([
  'ground',
  'nextDayAir',
  'nextDayAirSaver',
  'nextDayAirEarlyAm',
  'secondDayAir',
  'secondDayAirAm',
  'threeDaySelect',
  'worldwideExpress',
  'worldwideExpressPlus',
  'worldwideExpedited',
  'worldwideExpressSaver',
  'worldwideEconomyDDP',
  'worldwideEconomyDDU',
  'standard',
]);

export const rateRequestSchema = z.object({
  origin: addressSchema,
  destination: addressSchema,
  packages: z.array(packageSchema).min(1),
  serviceLevel: serviceLevelSchema.optional(),
  shipperAccountNumber: z.string().optional(),
  shipperName: z.string().optional(),
});

export type RateRequestInput = z.infer<typeof rateRequestSchema>;
