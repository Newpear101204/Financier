import { randomBytes, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { AuthService, digest } from './auth.js';
import { ApiError, categories, type Repository, type SendOtp, type SendNotification, type UserRecord } from './model.js';
import { NotificationDispatcher, queueBudgetAlerts } from './notifications.js';
import * as input from './validation.js';
import { summarize } from './finance.js';

interface Dependencies {
  repository: Repository; sendOtp: SendOtp; now?: () => number; otpSecret?: string;
  sendNotification?: SendNotification; automaticMail?: boolean;
  askAi?: (message: string, context: unknown, language: string) => Promise<string>;
}

export async function createApp(deps: Dependencies): Promise<FastifyInstance> {
  const now = deps.now ?? Date.now;
  const auth = new AuthService(deps.repository, deps.sendOtp, now, deps.otpSecret ?? randomBytes(32).toString('hex'), Boolean(deps.sendNotification));
  const app = Fastify({ bodyLimit: 16_384, logger: false, trustProxy: false });
  if (deps.sendNotification && deps.automaticMail !== false) {
    const dispatcher = new NotificationDispatcher(deps.repository, deps.sendNotification, now);
    let timer: ReturnType<typeof setInterval> | undefined;
    app.addHook('onReady', async () => {
      timer = setInterval(() => { void dispatcher.drain(); }, 15_000);
      timer.unref();
    });
    app.addHook('onResponse', async () => { void dispatcher.drain(); });
    app.addHook('onClose', async () => { clearInterval(timer); await dispatcher.drain(); });
  }
  await app.register(helmet);
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  app.addHook('onSend', async (_request, reply) => { reply.header('Cache-Control', 'no-store'); });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ code: 'VALIDATION', message: 'Dữ liệu không hợp lệ. Kiểm tra email, mật khẩu tối thiểu 12 ký tự, số tiền và ngày.' });
    if (error instanceof ApiError) return reply.code(error.statusCode).send({ code: error.code, message: error.message });
    const status = typeof error === 'object' && error !== null && 'statusCode' in error ? Number(error.statusCode) : 500;
    return reply.code(status >= 400 && status < 500 ? status : 503).send({ code: 'REQUEST_FAILED', message: 'Không thể thực hiện yêu cầu. Vui lòng thử lại sau.' });
  });
  const guarded = <T>(request: FastifyRequest, operation: (user: UserRecord) => Promise<{ user?: UserRecord; result: T }>): Promise<T> => {
    const header = request.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) throw new ApiError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập.');
    return auth.withSession(header.slice(7), async user => {
      const outcome = await operation(user);
      if (deps.sendNotification && outcome.user && outcome.user.finance !== user.finance) {
        outcome.user = queueBudgetAlerts(outcome.user, now());
      }
      return outcome;
    });
  };
  const authOptions = { config: { rateLimit: { max: 15, timeWindow: '15 minutes' } } };
  const accepted = { message: 'Nếu địa chỉ đủ điều kiện, email OTP sẽ được gửi. OTP có hiệu lực 10 phút.' };
  app.get('/health', async () => ({ status: 'ok' }));
  app.post('/auth/register', authOptions, async (request, reply) => {
    const body = input.credentials.parse(request.body);
    await auth.requestCode(body.email, 'register', body.password);
    return reply.code(202).send(accepted);
  });
  app.post('/auth/resend', authOptions, async (request, reply) => {
    await auth.requestCode(input.emailOnly.parse(request.body).email, 'register');
    return reply.code(202).send(accepted);
  });
  app.post('/auth/verify', authOptions, async request => {
    const body = input.verifyInput.parse(request.body);
    await auth.verify(body.email, body.code);
    return { message: 'Xác minh thành công. Bạn có thể đăng nhập.' };
  });
  app.post('/auth/login', authOptions, async request => {
    const body = input.credentials.parse(request.body);
    return auth.login(body.email, body.password);
  });
  app.post('/auth/forgot', authOptions, async (request, reply) => {
    await auth.requestCode(input.emailOnly.parse(request.body).email, 'reset');
    return reply.code(202).send(accepted);
  });
  app.post('/auth/reset', authOptions, async request => {
    const body = input.resetInput.parse(request.body);
    await auth.verify(body.email, body.code, body.password);
    return { message: 'Đã đổi mật khẩu và thu hồi mọi phiên đăng nhập.' };
  });
  app.post('/auth/logout', async request => guarded(request, async user => ({ user: { ...user, sessions: user.sessions.filter(item => item.hash !== digest((request.headers.authorization ?? '').slice(7))) }, result: { ok: true } })));
  app.get('/state', async request => guarded(request, async user => ({ result: { email: user.email, ...user.finance, categories } })));
  app.post('/accounts', async request => guarded(request, async user => {
    const body = input.accountInput.parse(request.body);
    if (user.finance.accounts.length >= 30) throw new ApiError(400, 'ACCOUNT_LIMIT', 'Tối đa 30 tài khoản.');
    const account = { ...body, id: randomUUID() };
    return { user: { ...user, finance: { ...user.finance, accounts: [...user.finance.accounts, account] } }, result: account };
  }));
  app.post('/transactions', async request => guarded(request, async user => {
    const body = input.transactionInput.parse(request.body);
    if (!user.finance.accounts.some(account => account.id === body.accountId)) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
    if (user.finance.transactions.length >= 5000) throw new ApiError(400, 'TRANSACTION_LIMIT', 'Phiên bản đồ án hỗ trợ tối đa 5000 giao dịch mỗi người dùng.');
    if (body.date > new Date(now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })) throw new ApiError(400, 'FUTURE_DATE', 'Ngày giao dịch không được ở tương lai.');
    const transaction = { ...body, id: randomUUID() };
    return { user: { ...user, finance: { ...user.finance, transactions: [...user.finance.transactions, transaction] } }, result: transaction };
  }));
  app.put('/transactions/:id', async request => guarded(request, async user => {
    const id = z.object({ id: z.string().uuid() }).parse(request.params).id;
    const body = input.transactionInput.parse(request.body);
    if (!user.finance.accounts.some(account => account.id === body.accountId) || !user.finance.transactions.some(item => item.id === id)) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy giao dịch hoặc tài khoản.');
    if (body.date > new Date(now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })) throw new ApiError(400, 'FUTURE_DATE', 'Ngày giao dịch không được ở tương lai.');
    const transaction = { ...body, id };
    return { user: { ...user, finance: { ...user.finance, transactions: user.finance.transactions.map(item => item.id === id ? transaction : item) } }, result: transaction };
  }));
  app.delete('/transactions/:id', async request => guarded(request, async user => {
    const id = z.object({ id: z.string().uuid() }).parse(request.params).id;
    if (!user.finance.transactions.some(item => item.id === id)) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy giao dịch.');
    return { user: { ...user, finance: { ...user.finance, transactions: user.finance.transactions.filter(item => item.id !== id) } }, result: { ok: true } };
  }));
  app.put('/budgets', async request => guarded(request, async user => {
    const budget = input.budgetInput.parse(request.body);
    return { user: { ...user, finance: { ...user.finance, budgets: [...user.finance.budgets.filter(item => item.month !== budget.month || item.currency !== budget.currency), budget] } }, result: budget };
  }));
  app.post('/assistant', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async request => {
    const body = input.chatInput.parse(request.body);
    if (!deps.askAi) throw new ApiError(503, 'AI_UNAVAILABLE', 'Trợ lý AI chưa được cấu hình.');
    const context = await guarded(request, async user => ({ result: summarize(user.finance, body.currency, body.month, new Date(now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })) }));
    const answer = await deps.askAi(body.message, { currency: body.currency, month: body.month, ...context }, body.language);
    return { answer };
  });
  return app;
}
