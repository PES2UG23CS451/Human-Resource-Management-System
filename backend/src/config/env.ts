import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  API_PORT: z.coerce.number().int().positive().default(Number(process.env.PORT) || 4000),
  FRONTEND_ORIGIN: z.string().url().default(process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export const config = schema.parse(process.env);
