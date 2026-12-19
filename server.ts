import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  changeBusinessPassword,
  createUserBusiness,
  deleteUserBusiness,
  getBusinessSecurityStatus,
  isValidBizId,
  loadUserBusinesses,
  loadUserERPState,
  renameUserBusiness,
  saveUserERPState,
  saveUserOriginalState,
  setupBusinessPassword,
  updateUserSheetsMeta,
  validateNewBusinessPassword,
  verifyBusinessPassword,
} from './src/db/erpStore.ts';
import type { ERPState } from './src/erp/types.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.use(express.json({ limit: '25mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

function resolveRequestBizId(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return 'default';
  if (isValidBizId(raw)) return raw.trim();
  return null;
}

app.get('/api/erp/businesses', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const businesses = loadUserBusinesses(uid);
    res.json({ ok: true, businesses });
  } catch (error: unknown) {
    console.error('GET /api/erp/businesses failed:', error);
    res.status(500).json({ error: 'Unable to load businesses right now.' });
  }
});

app.post('/api/erp/businesses', requireAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body as { name?: unknown; subtitle?: unknown } | null;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const subtitle = typeof body?.subtitle === 'string' ? body.subtitle.trim() : '';
    if (!name || name.length > 80) {
      res.status(400).json({ error: 'Please enter a business name (1–80 characters).' });
      return;
    }
    if (subtitle.length > 60) {
      res.status(400).json({ error: 'Subtitle must be 60 characters or fewer.' });
      return;
    }
    const uid = req.user!.uid;
    const result = createUserBusiness(uid, name, subtitle || undefined);
    res.status(201).json({ ok: true, ...result });
  } catch (error: unknown) {
    console.error('POST /api/erp/businesses failed:', error);
    res.status(500).json({ error: 'Unable to create business right now.' });
  }
});

app.get('/api/erp/business-security/status', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    res.json({ ok: true, ...getBusinessSecurityStatus(uid) });
  } catch (error: unknown) {
    console.error('GET /api/erp/business-security/status failed:', error);
    res.status(500).json({ error: 'Unable to check password status right now.' });
  }
});

app.post('/api/erp/business-security/setup', requireAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body as { password?: unknown } | null;
    const validated = validateNewBusinessPassword(body?.password);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const uid = req.user!.uid;
    const result = setupBusinessPassword(uid, validated.value);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, configured: true, source: result.source });
  } catch (error: unknown) {
    console.error('POST /api/erp/business-security/setup failed:', error);
    res.status(500).json({ error: 'Unable to set security password right now.' });
  }
});

app.post('/api/erp/business-security/change', requireAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body as { currentPassword?: unknown; newPassword?: unknown } | null;
    const validated = validateNewBusinessPassword(body?.newPassword);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const uid = req.user!.uid;
    const result = changeBusinessPassword(uid, body?.currentPassword, validated.value);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ ok: true, configured: true, source: 'user' });
  } catch (error: unknown) {
    console.error('POST /api/erp/business-security/change failed:', error);
    res.status(500).json({ error: 'Unable to update security password right now.' });
  }
});

app.patch('/api/erp/businesses/:bizId', requireAuth, (req: AuthRequest, res) => {
  try {
    const rawBizId = req.params['bizId'];
    if (!isValidBizId(rawBizId)) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }
    const body = req.body as { name?: unknown; subtitle?: unknown; password?: unknown } | null;
    const uid = req.user!.uid;
    const pwCheck = verifyBusinessPassword(uid, body?.password);
    if (!pwCheck.ok) {
      res.status(pwCheck.status).json({ error: pwCheck.error, code: pwCheck.code });
      return;
    }
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const subtitle = typeof body?.subtitle === 'string' ? body.subtitle.trim() : '';
    if (!name || name.length > 80) {
      res.status(400).json({ error: 'Please enter a business name (1–80 characters).' });
      return;
    }
    if (subtitle.length > 60) {
      res.status(400).json({ error: 'Subtitle must be 60 characters or fewer.' });
      return;
    }
    const result = renameUserBusiness(uid, rawBizId.trim(), name, subtitle || undefined);
    if (!result) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    res.json({ ok: true, ...result });
  } catch (error: unknown) {
    console.error('PATCH /api/erp/businesses/:bizId failed:', error);
    res.status(500).json({ error: 'Unable to update business right now.' });
  }
});

app.delete('/api/erp/businesses/:bizId', requireAuth, (req: AuthRequest, res) => {
  try {
    const rawBizId = req.params['bizId'];
    if (!isValidBizId(rawBizId)) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }
    const bizId = rawBizId.trim();
    if (bizId === 'default') {
      res.status(400).json({ error: 'The primary business cannot be deleted.' });
      return;
    }
    const uid = req.user!.uid;
    const body = req.body as { password?: unknown } | null;
    const headerPw = req.headers['x-business-password'];
    const rawHeaderPw = Array.isArray(headerPw) ? headerPw[0] : headerPw;
    const candidatePassword =
      typeof body?.password === 'string'
        ? body.password
        : typeof rawHeaderPw === 'string'
          ? rawHeaderPw
          : '';
    const pwCheck = verifyBusinessPassword(uid, candidatePassword);
    if (!pwCheck.ok) {
      res.status(pwCheck.status).json({ error: pwCheck.error, code: pwCheck.code });
      return;
    }
    const result = deleteUserBusiness(uid, bizId);
    if (!result) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    res.json({ ok: true, ...result });
  } catch (error: unknown) {
    console.error('DELETE /api/erp/businesses/:bizId failed:', error);
    res.status(500).json({ error: 'Unable to delete business right now.' });
  }
});

app.get('/api/erp/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bizId = resolveRequestBizId(req.query['bizId']);
    if (!bizId) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const result = await loadUserERPState(uid, email, bizId);
    res.json(result);
  } catch (error: unknown) {
    console.error('GET /api/erp/state failed:', error);
    res.status(500).json({ error: 'Unable to load records right now. Please try again later.' });
  }
});

app.put('/api/erp/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as { state?: Partial<ERPState>; bizId?: unknown } | null;
    if (!body || typeof body !== 'object' || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
      res.status(400).json({ error: 'Invalid request payload' });
      return;
    }
    const bizId = resolveRequestBizId(body.bizId ?? req.query['bizId']);
    if (!bizId) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const saved = await saveUserERPState(uid, email, body.state, bizId);
    res.json({ ok: true, state: saved });
  } catch (error: unknown) {
    console.error('PUT /api/erp/state failed:', error);
    res.status(500).json({ error: 'Unable to save records right now. Please try again later.' });
  }
});

app.put('/api/erp/original-state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as { state?: Partial<ERPState>; bizId?: unknown } | null;
    if (!body || typeof body !== 'object' || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
      res.status(400).json({ error: 'Invalid request payload' });
      return;
    }
    const bizId = resolveRequestBizId(body.bizId ?? req.query['bizId']);
    if (!bizId) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const saved = await saveUserOriginalState(uid, email, body.state, bizId);
    res.json({ ok: true, originalState: saved });
  } catch (error: unknown) {
    console.error('PUT /api/erp/original-state failed:', error);
    res.status(500).json({ error: 'Unable to save original snapshot right now. Please try again later.' });
  }
});

app.patch('/api/erp/sheets-meta', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body as { spreadsheetId?: string | null; lastBackupAt?: string | null; bizId?: unknown } | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request payload' });
      return;
    }
    const bizId = resolveRequestBizId(body.bizId ?? req.query['bizId']);
    if (!bizId) {
      res.status(400).json({ error: 'Invalid business identifier.' });
      return;
    }

    const rawId = body.spreadsheetId;
    if (rawId !== null && rawId !== undefined && (typeof rawId !== 'string' || !/^[a-zA-Z0-9-_]{0,128}$/.test(rawId.trim()))) {
      res.status(400).json({ error: 'Invalid spreadsheet identifier' });
      return;
    }

    const rawDate = body.lastBackupAt;
    if (rawDate !== null && rawDate !== undefined && typeof rawDate !== 'string') {
      res.status(400).json({ error: 'Invalid timestamp' });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const sheetsMeta = await updateUserSheetsMeta(
      uid,
      email,
      rawId ? rawId.trim() : null,
      rawDate ? rawDate.trim() : null,
      bizId,
    );
    res.json({ ok: true, sheetsMeta });
  } catch (error: unknown) {
    console.error('PATCH /api/erp/sheets-meta failed:', error);
    res.status(500).json({ error: 'Unable to save spreadsheet metadata right now. Please try again later.' });
  }
});

async function startServer() {
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
    const errType = (err as { type?: unknown })?.type;
    if (status === 413 || errType === 'entity.too.large') {
      res.status(413).json({ error: 'Workspace data exceeds the 25MB upload limit.' });
      return;
    }
    if (status === 400 && errType === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    console.error('API middleware error:', err);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: 'Unable to process request right now. Please try again later.',
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
