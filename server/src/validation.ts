import { z } from 'zod';
import { categories } from './model.js';

export const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(12).max(128);
export const credentials = z.object({ email, password }).strict();
export const emailOnly = z.object({ email }).strict();
export const verifyInput = z.object({ email, code: z.string().regex(/^\d{6}$/) }).strict();
export const resetInput = verifyInput.extend({ password });
export const currency = z.enum(['VND', 'USD']);
export const minor = z.number().int().positive().max(1_000_000_000_000);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');
export const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const accountInput = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(['cash', 'bank', 'ewallet']), currency, openingMinor: z.number().int().min(0).max(1_000_000_000_000) }).strict();
export const transactionInput = z.object({ accountId: z.string().uuid(), categoryId: z.string().refine(id => categories.some(category => category.id === id)), amountMinor: minor, date: isoDate, note: z.string().trim().max(200).default('') }).strict();
export const budgetInput = z.object({ month, currency, limitMinor: minor }).strict();
export const chatInput = z.object({ message: z.string().trim().min(1).max(1000), currency, month, consent: z.literal(true), language: z.enum(['vi', 'en']).default('vi') }).strict();
