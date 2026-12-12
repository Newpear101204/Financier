import { z } from 'zod';

const optionalText = z.preprocess(value => value === '' ? undefined : value, z.string().optional());
const schema = z.object({
  DATABASE_URL: z.string().url(), OTP_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(1024).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'), SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: optionalText, SMTP_PASSWORD: optionalText, SMTP_FROM: z.string().email(),
  GEMINI_API_KEY: optionalText,
  GEMINI_MODEL: z.preprocess(value => value === '' ? undefined : value, z.string().regex(/^[a-zA-Z0-9.-]+$/).optional()),
});

export function parseConfig(environment: NodeJS.ProcessEnv): z.infer<typeof schema> {
  const parsed = schema.safeParse(environment);
  if (!parsed.success) throw new Error('Configuration missing or invalid. Check server/.env against .env.example.');
  return parsed.data;
}
