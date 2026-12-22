import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { getBlankState, normalizeState } from '../erp/seed.ts';
import type { BusinessProfile, ERPState } from '../erp/types.ts';
import { db, isDatabaseConfigured } from './index.ts';
import {
  erpAccounts,
  erpAdjustments,
  erpAssets,
  erpAudits,
  erpConsumableAllocations,
  erpConsumptionFlags,
  erpCustomers,
  erpEmployees,
  erpExpenseCategories,
  erpExpenses,
  erpFinishedGoods,
  erpItems,
  erpItemWeightFlags,
  erpMaterialHistory,
  erpMaterials,
  erpPayments,
  erpPayrolls,
  erpProductions,
  erpPurchases,
  erpRawMaterials,
  erpReceipts,
  erpReconciliations,
  erpSales,
  erpStandardLogs,
  erpStandards,
  erpUnitCosts,
  erpVendors,
  erpWorkspaces,
  users,
} from './schema.ts';

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function toNullableFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function isTransientDbError(error: unknown): boolean {
  const err = error as { code?: string; message?: string; cause?: unknown };
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  if (
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08000' ||
    code === '08003' ||
    code === '08006' ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED'
  ) {
    return true;
  }
  if (
    msg.includes('connection terminated') ||
    msg.includes('connection reset') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('epipe') ||
    msg.includes('cannot use a pool after calling end')
  ) {
    return true;
  }
  if (err?.cause && err.cause !== error) {
    return isTransientDbError(err.cause);
  }
  return false;
}

async function withDbRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxRetries || !isTransientDbError(error)) {
        throw error;
      }
      attempt += 1;
      await new Promise(resolve => setTimeout(resolve, 250 * attempt));
    }
  }
}

export async function getOrCreateUser(uid: string, email: string) {
  try {
    return await withDbRetry(async () => {
      const result = await db
        .insert(users)
        .values({ uid, email: email || '' })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: email || '' },
        })
        .returning();
      return result[0];
    });
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to verify user workspace right now. Please try again later.', { cause: error });
  }
}

export interface SheetsMeta {
  spreadsheetId: string | null;
  lastBackupAt: string | null;
}

interface MemoryWorkspace {
  exists: boolean;
  state: ERPState | null;
  originalState: ERPState | null;
  sheetsMeta: SheetsMeta;
}

const LOCAL_STORE_DIR = path.resolve(process.cwd(), '.foundrycast-data');
const LOCAL_STORE_FILE = path.join(LOCAL_STORE_DIR, 'workspaces.json');
const BUSINESSES_FILE = path.join(LOCAL_STORE_DIR, 'businesses.json');

const BIZ_ID_RE = /^(default|biz_[a-zA-Z0-9_-]{1,48})$/;

export function isValidBizId(raw: unknown): raw is string {
  return typeof raw === 'string' && BIZ_ID_RE.test(raw.trim());
}

export function normalizeBizId(raw?: unknown): string {
  if (raw === null || raw === undefined || raw === '') return 'default';
  if (typeof raw === 'string' && BIZ_ID_RE.test(raw.trim())) return raw.trim();
  return 'default';
}

function getWorkspaceStorageKey(uid: string, bizId: string): string {
  return bizId === 'default' ? uid : `${uid}__${bizId}`;
}

const memoryWorkspaces = new Map<string, MemoryWorkspace>();
let localStoreLoaded = false;

const memoryBusinesses = new Map<string, BusinessProfile[]>();
let businessesStoreLoaded = false;

function ensureBusinessesStoreLoaded(): void {
  if (businessesStoreLoaded) return;
  businessesStoreLoaded = true;
  try {
    if (!fs.existsSync(BUSINESSES_FILE)) return;
    const raw = fs.readFileSync(BUSINESSES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [uid, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const clean: BusinessProfile[] = list
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .map(b => ({
          id: typeof b.id === 'string' && BIZ_ID_RE.test(b.id) ? b.id : 'default',
          name: String(b.name || 'Saleem Industry').trim().slice(0, 80) || 'Saleem Industry',
          subtitle: b.subtitle ? String(b.subtitle).trim().slice(0, 60) : undefined,
          createdAt: String(b.createdAt || new Date().toISOString()),
        }));
      if (clean.length > 0) {
        if (!clean.some(b => b.id === 'default')) {
          clean.unshift({
            id: 'default',
            name: 'Saleem Industry',
            subtitle: 'Factory 1',
            createdAt: new Date().toISOString(),
          });
        }
        memoryBusinesses.set(uid, clean);
      }
    }
  } catch (err) {
    console.warn('[AI Studio] Could not load businesses registry:', err);
  }
}

function persistBusinessesStore(): void {
  try {
    if (!fs.existsSync(LOCAL_STORE_DIR)) {
      fs.mkdirSync(LOCAL_STORE_DIR, { recursive: true });
    }
    const serialized: Record<string, BusinessProfile[]> = {};
    for (const [uid, list] of memoryBusinesses.entries()) {
      serialized[uid] = list;
    }
    const tmpFile = `${BUSINESSES_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(serialized, null, 2), 'utf8');
    fs.renameSync(tmpFile, BUSINESSES_FILE);
  } catch (err) {
    console.warn('[AI Studio] Could not persist businesses registry:', err);
  }
}

export function loadUserBusinesses(uid: string): BusinessProfile[] {
  ensureBusinessesStoreLoaded();
  let list = memoryBusinesses.get(uid);
  if (!list || list.length === 0) {
    list = [
      {
        id: 'default',
        name: 'Saleem Industry',
        subtitle: 'Factory 1',
        createdAt: new Date().toISOString(),
      },
    ];
    memoryBusinesses.set(uid, list);
    persistBusinessesStore();
  }
  return list.map(b => ({ ...b }));
}

export function createUserBusiness(
  uid: string,
  name: string,
  subtitle?: string,
): { business: BusinessProfile; businesses: BusinessProfile[] } {
  const list = loadUserBusinesses(uid);
  const cleanName = name.trim().slice(0, 80);
  const cleanSubtitle = subtitle ? subtitle.trim().slice(0, 60) : undefined;
  const bizId = `biz_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const business: BusinessProfile = {
    id: bizId,
    name: cleanName,
    ...(cleanSubtitle ? { subtitle: cleanSubtitle } : {}),
    createdAt: new Date().toISOString(),
  };
  const nextList = [...list, business];
  memoryBusinesses.set(uid, nextList);
  persistBusinessesStore();

  // Initialize a completely separate blank workspace for this factory
  const storageKey = getWorkspaceStorageKey(uid, bizId);
  const entry = getMemoryWorkspace(storageKey);
  entry.exists = true;
  entry.state = normalizeState(getBlankState());
  entry.originalState = null;
  entry.sheetsMeta = { spreadsheetId: null, lastBackupAt: null };
  persistLocalStore();

  return { business: { ...business }, businesses: nextList.map(b => ({ ...b })) };
}

export function renameUserBusiness(
  uid: string,
  bizId: string,
  name: string,
  subtitle?: string,
): { business: BusinessProfile; businesses: BusinessProfile[] } | null {
  const list = loadUserBusinesses(uid);
  const idx = list.findIndex(b => b.id === bizId);
  if (idx === -1) return null;
  const cleanName = name.trim().slice(0, 80);
  const cleanSubtitle = subtitle ? subtitle.trim().slice(0, 60) : undefined;
  const updated: BusinessProfile = {
    ...list[idx],
    name: cleanName,
    subtitle: cleanSubtitle || undefined,
  };
  const nextList = list.map((b, i) => (i === idx ? updated : b));
  memoryBusinesses.set(uid, nextList);
  persistBusinessesStore();
  return { business: { ...updated }, businesses: nextList.map(b => ({ ...b })) };
}

export function deleteUserBusiness(
  uid: string,
  bizId: string,
): { businesses: BusinessProfile[] } | null {
  if (bizId === 'default') return null;
  const list = loadUserBusinesses(uid);
  if (!list.some(b => b.id === bizId)) return null;
  const nextList = list.filter(b => b.id !== bizId);
  memoryBusinesses.set(uid, nextList);
  persistBusinessesStore();

  ensureLocalStoreLoaded();
  const storageKey = getWorkspaceStorageKey(uid, bizId);
  if (memoryWorkspaces.has(storageKey)) {
    memoryWorkspaces.delete(storageKey);
    persistLocalStore();
  }

  return { businesses: nextList.map(b => ({ ...b })) };
}

// ============================================================
// Business Edit / Delete Security Password (server-side only)
// ============================================================
const SECURITY_FILE = path.join(LOCAL_STORE_DIR, 'business-security.json');
const MIN_BIZ_PASSWORD_LEN = 6;
const MAX_BIZ_PASSWORD_LEN = 128;

interface StoredPasswordRecord {
  salt: string;
  hash: string;
  algorithm: 'scrypt';
  updatedAt: string;
}

export type BusinessSecuritySource = 'env' | 'user' | 'none';

const memorySecurity = new Map<string, StoredPasswordRecord>();
let securityStoreLoaded = false;

const failedPasswordAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 60_000;

function ensureSecurityStoreLoaded(): void {
  if (securityStoreLoaded) return;
  securityStoreLoaded = true;
  try {
    if (!fs.existsSync(SECURITY_FILE)) return;
    const raw = fs.readFileSync(SECURITY_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [uid, rec] of Object.entries(parsed)) {
      if (!rec || typeof rec !== 'object') continue;
      const r = rec as Partial<StoredPasswordRecord>;
      if (
        typeof r.salt === 'string' &&
        typeof r.hash === 'string' &&
        r.salt.length >= 16 &&
        r.hash.length >= 64
      ) {
        memorySecurity.set(uid, {
          salt: r.salt,
          hash: r.hash,
          algorithm: 'scrypt',
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.warn('[AI Studio] Could not load business security store:', err);
  }
}

function persistSecurityStore(): void {
  try {
    if (!fs.existsSync(LOCAL_STORE_DIR)) {
      fs.mkdirSync(LOCAL_STORE_DIR, { recursive: true });
    }
    const serialized: Record<string, StoredPasswordRecord> = {};
    for (const [uid, rec] of memorySecurity.entries()) {
      serialized[uid] = rec;
    }
    const tmpFile = `${SECURITY_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(serialized, null, 2), 'utf8');
    fs.renameSync(tmpFile, SECURITY_FILE);
  } catch (err) {
    console.warn('[AI Studio] Could not persist business security store:', err);
  }
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvBusinessPassword(): string {
  const raw = process.env['BUSINESS_ADMIN_PASSWORD'];
  return typeof raw === 'string' ? raw : '';
}

export function getBusinessSecurityStatus(uid: string): {
  configured: boolean;
  source: BusinessSecuritySource;
} {
  if (getEnvBusinessPassword().length > 0) {
    return { configured: true, source: 'env' };
  }
  ensureSecurityStoreLoaded();
  if (memorySecurity.has(uid)) {
    return { configured: true, source: 'user' };
  }
  return { configured: false, source: 'none' };
}

export function validateNewBusinessPassword(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Please enter a valid password.' };
  }
  if (raw.length < MIN_BIZ_PASSWORD_LEN) {
    return { ok: false, error: `Password must be at least ${MIN_BIZ_PASSWORD_LEN} characters long.` };
  }
  if (raw.length > MAX_BIZ_PASSWORD_LEN) {
    return { ok: false, error: `Password must be ${MAX_BIZ_PASSWORD_LEN} characters or fewer.` };
  }
  return { ok: true, value: raw };
}

export function setupBusinessPassword(
  uid: string,
  newPassword: string,
): { ok: true; source: BusinessSecuritySource } | { ok: false; status: number; error: string } {
  const status = getBusinessSecurityStatus(uid);
  if (status.configured) {
    return {
      ok: false,
      status: 409,
      error: 'A business security password is already configured.',
    };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(newPassword, salt);
  memorySecurity.set(uid, {
    salt,
    hash,
    algorithm: 'scrypt',
    updatedAt: new Date().toISOString(),
  });
  persistSecurityStore();
  failedPasswordAttempts.delete(uid);
  return { ok: true, source: 'user' };
}

export function verifyBusinessPassword(
  uid: string,
  candidate: unknown,
):
  | { ok: true }
  | { ok: false; status: number; code: 'PASSWORD_NOT_SET' | 'RATE_LIMITED' | 'INVALID_PASSWORD'; error: string } {
  const envPw = getEnvBusinessPassword();
  const status = getBusinessSecurityStatus(uid);
  if (!status.configured) {
    return {
      ok: false,
      status: 403,
      code: 'PASSWORD_NOT_SET',
      error: 'Please set a Business Security Password first.',
    };
  }

  const now = Date.now();
  const bucket = failedPasswordAttempts.get(uid);
  if (bucket && bucket.resetAt > now && bucket.count >= MAX_FAILED_ATTEMPTS) {
    const waitSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: `Too many incorrect attempts. Please wait ${waitSec} seconds and try again.`,
    };
  }

  const pw = typeof candidate === 'string' ? candidate : '';
  let matches = false;
  if (pw.length > 0 && pw.length <= MAX_BIZ_PASSWORD_LEN) {
    if (envPw.length > 0) {
      matches = safeEqualStrings(pw, envPw);
    } else {
      ensureSecurityStoreLoaded();
      const record = memorySecurity.get(uid);
      if (record) {
        const computed = hashPasswordScrypt(pw, record.salt);
        const bufA = Buffer.from(computed, 'hex');
        const bufB = Buffer.from(record.hash, 'hex');
        matches = bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
      }
    }
  }

  if (!matches) {
    const nextBucket =
      bucket && bucket.resetAt > now
        ? { count: bucket.count + 1, resetAt: bucket.resetAt }
        : { count: 1, resetAt: now + ATTEMPT_WINDOW_MS };
    failedPasswordAttempts.set(uid, nextBucket);
    return {
      ok: false,
      status: 403,
      code: 'INVALID_PASSWORD',
      error: 'Incorrect password. Please try again.',
    };
  }

  failedPasswordAttempts.delete(uid);
  return { ok: true };
}

export function changeBusinessPassword(
  uid: string,
  currentPassword: unknown,
  newPassword: string,
): { ok: true } | { ok: false; status: number; code?: string; error: string } {
  const status = getBusinessSecurityStatus(uid);
  if (status.source === 'env') {
    return {
      ok: false,
      status: 400,
      error: 'Password is managed by server environment configuration.',
    };
  }
  const verify = verifyBusinessPassword(uid, currentPassword);
  if (!verify.ok) {
    return verify;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(newPassword, salt);
  memorySecurity.set(uid, {
    salt,
    hash,
    algorithm: 'scrypt',
    updatedAt: new Date().toISOString(),
  });
  persistSecurityStore();
  return { ok: true };
}

function ensureLocalStoreLoaded(): void {
  if (localStoreLoaded) return;
  localStoreLoaded = true;
  try {
    if (!fs.existsSync(LOCAL_STORE_FILE)) return;
    const raw = fs.readFileSync(LOCAL_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, Partial<MemoryWorkspace>>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [uid, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      memoryWorkspaces.set(uid, {
        exists: Boolean(entry.exists),
        state: entry.state ? normalizeState(entry.state) : null,
        originalState: entry.originalState ? normalizeState(entry.originalState) : null,
        sheetsMeta: {
          spreadsheetId: entry.sheetsMeta?.spreadsheetId ?? null,
          lastBackupAt: entry.sheetsMeta?.lastBackupAt ?? null,
        },
      });
    }
  } catch (err) {
    console.warn('[AI Studio] Could not load persisted local workspace store:', err);
  }
}

function persistLocalStore(): void {
  try {
    if (!fs.existsSync(LOCAL_STORE_DIR)) {
      fs.mkdirSync(LOCAL_STORE_DIR, { recursive: true });
    }
    const serialized: Record<string, MemoryWorkspace> = {};
    for (const [uid, entry] of memoryWorkspaces.entries()) {
      serialized[uid] = entry;
    }
    const tmpFile = `${LOCAL_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(serialized), 'utf8');
    fs.renameSync(tmpFile, LOCAL_STORE_FILE);
  } catch (err) {
    console.warn('[AI Studio] Could not persist local workspace store:', err);
  }
}

function getMemoryWorkspace(storageKey: string): MemoryWorkspace {
  ensureLocalStoreLoaded();
  let entry = memoryWorkspaces.get(storageKey);
  if (!entry) {
    entry = {
      exists: false,
      state: null,
      originalState: null,
      sheetsMeta: { spreadsheetId: null, lastBackupAt: null },
    };
    memoryWorkspaces.set(storageKey, entry);
  }
  return entry;
}

export async function saveUserOriginalState(
  uid: string,
  _email: string,
  rawState: Partial<ERPState>,
  bizId = 'default',
): Promise<ERPState> {
  const cleanBiz = normalizeBizId(bizId);
  const clean = normalizeState(rawState);
  const entry = getMemoryWorkspace(getWorkspaceStorageKey(uid, cleanBiz));
  entry.originalState = clean;
  if (!entry.exists) {
    entry.exists = true;
    entry.state = clean;
  }
  persistLocalStore();
  return clean;
}

export async function loadUserERPState(
  uid: string,
  email: string,
  bizId = 'default',
): Promise<{
  exists: boolean;
  state: ERPState | null;
  originalState: ERPState | null;
  sheetsMeta: SheetsMeta;
}> {
  const cleanBiz = normalizeBizId(bizId);
  if (!isDatabaseConfigured || cleanBiz !== 'default') {
    const entry = getMemoryWorkspace(getWorkspaceStorageKey(uid, cleanBiz));
    return {
      exists: entry.exists,
      state: entry.state ? normalizeState(entry.state) : null,
      originalState: entry.originalState ? normalizeState(entry.originalState) : null,
      sheetsMeta: { ...entry.sheetsMeta },
    };
  }

  try {
    return await withDbRetry(async () => {
      const user = await getOrCreateUser(uid, email);
      const workspaceRows = await db
        .select()
        .from(erpWorkspaces)
        .where(eq(erpWorkspaces.userId, user.id));

      if (workspaceRows.length === 0) {
        return {
          exists: false,
          state: null,
          originalState: null,
          sheetsMeta: { spreadsheetId: null, lastBackupAt: null },
        };
      }

    const workspace = workspaceRows[0];

    const [
      materialsRows,
      standardsRows,
      standardLogsRows,
      materialHistoryRows,
      itemsRows,
      customersRows,
      vendorsRows,
      accountsRows,
      employeesRows,
      assetsRows,
      rawMaterialsRows,
      finishedGoodsRows,
      productionsRows,
      consumableAllocationsRows,
      unitCostsRows,
      purchasesRows,
      salesRows,
      auditsRows,
      reconciliationsRows,
      consumptionFlagsRows,
      itemWeightFlagsRows,
      expenseCategoriesRows,
      expensesRows,
      payrollsRows,
      receiptsRows,
      paymentsRows,
      adjustmentsRows,
    ] = await Promise.all([
      db.select().from(erpMaterials).where(eq(erpMaterials.userId, user.id)).orderBy(asc(erpMaterials.id)),
      db.select().from(erpStandards).where(eq(erpStandards.userId, user.id)).orderBy(asc(erpStandards.id)),
      db.select().from(erpStandardLogs).where(eq(erpStandardLogs.userId, user.id)).orderBy(asc(erpStandardLogs.id)),
      db.select().from(erpMaterialHistory).where(eq(erpMaterialHistory.userId, user.id)).orderBy(asc(erpMaterialHistory.id)),
      db.select().from(erpItems).where(eq(erpItems.userId, user.id)).orderBy(asc(erpItems.id)),
      db.select().from(erpCustomers).where(eq(erpCustomers.userId, user.id)).orderBy(asc(erpCustomers.id)),
      db.select().from(erpVendors).where(eq(erpVendors.userId, user.id)).orderBy(asc(erpVendors.id)),
      db.select().from(erpAccounts).where(eq(erpAccounts.userId, user.id)).orderBy(asc(erpAccounts.id)),
      db.select().from(erpEmployees).where(eq(erpEmployees.userId, user.id)).orderBy(asc(erpEmployees.id)),
      db.select().from(erpAssets).where(eq(erpAssets.userId, user.id)).orderBy(asc(erpAssets.id)),
      db.select().from(erpRawMaterials).where(eq(erpRawMaterials.userId, user.id)).orderBy(asc(erpRawMaterials.id)),
      db.select().from(erpFinishedGoods).where(eq(erpFinishedGoods.userId, user.id)).orderBy(asc(erpFinishedGoods.id)),
      db.select().from(erpProductions).where(eq(erpProductions.userId, user.id)).orderBy(asc(erpProductions.id)),
      db.select().from(erpConsumableAllocations).where(eq(erpConsumableAllocations.userId, user.id)).orderBy(asc(erpConsumableAllocations.id)),
      db.select().from(erpUnitCosts).where(eq(erpUnitCosts.userId, user.id)).orderBy(asc(erpUnitCosts.id)),
      db.select().from(erpPurchases).where(eq(erpPurchases.userId, user.id)).orderBy(asc(erpPurchases.id)),
      db.select().from(erpSales).where(eq(erpSales.userId, user.id)).orderBy(asc(erpSales.id)),
      db.select().from(erpAudits).where(eq(erpAudits.userId, user.id)).orderBy(asc(erpAudits.id)),
      db.select().from(erpReconciliations).where(eq(erpReconciliations.userId, user.id)).orderBy(asc(erpReconciliations.id)),
      db.select().from(erpConsumptionFlags).where(eq(erpConsumptionFlags.userId, user.id)).orderBy(asc(erpConsumptionFlags.id)),
      db.select().from(erpItemWeightFlags).where(eq(erpItemWeightFlags.userId, user.id)).orderBy(asc(erpItemWeightFlags.id)),
      db.select().from(erpExpenseCategories).where(eq(erpExpenseCategories.userId, user.id)).orderBy(asc(erpExpenseCategories.id)),
      db.select().from(erpExpenses).where(eq(erpExpenses.userId, user.id)).orderBy(asc(erpExpenses.id)),
      db.select().from(erpPayrolls).where(eq(erpPayrolls.userId, user.id)).orderBy(asc(erpPayrolls.id)),
      db.select().from(erpReceipts).where(eq(erpReceipts.userId, user.id)).orderBy(asc(erpReceipts.id)),
      db.select().from(erpPayments).where(eq(erpPayments.userId, user.id)).orderBy(asc(erpPayments.id)),
      db.select().from(erpAdjustments).where(eq(erpAdjustments.userId, user.id)).orderBy(asc(erpAdjustments.id)),
    ]);

    const parseJsonArray = <T>(raw: string | null | undefined): T[] | undefined => {
      if (!raw) return undefined;
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as T[]) : undefined;
      } catch {
        return undefined;
      }
    };

    const assembled: Partial<ERPState> = {
      isBlankInitialized: workspace.isBlankInitialized,
      materials: materialsRows.map(r => ({
        id: r.recordId,
        name: r.name,
        kind: (r.materialType === 'Consumable' ? 'Consumable' : 'Raw Material') as 'Raw Material' | 'Consumable',
        unit: r.unit || (r.materialType === 'Consumable' ? 'Ltr' : 'KG'),
      })),
      standards: standardsRows.map(r => ({
        id: r.recordId,
        materialId: r.materialId || undefined,
        material: r.material,
        processType: r.processType,
        isDefault: r.isDefault,
        batchBasisKg: r.batchBasisKg,
        wastagePct: r.wastagePct,
        furnaceOilLtr: r.furnaceOilLtr,
        lubeOilLtr: r.lubeOilLtr,
        crucibleLifeKg: r.crucibleLifeKg,
        linkedConsumables: parseJsonArray<NonNullable<ERPState['standards'][number]['linkedConsumables']>[number]>(
          r.linkedConsumablesJson
        ),
        notes: r.notes,
      })),
      standardLogs: standardLogsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        timestamp: r.timestamp,
        action: r.action,
        standardId: r.standardId,
        materialId: r.materialId || undefined,
        material: r.material,
        processType: r.processType || undefined,
        changeSummary: r.changeSummary,
      })),
      materialHistory: materialHistoryRows.map(r => ({
        id: r.recordId,
        date: r.date,
        timestamp: r.timestamp,
        materialId: r.materialId,
        materialName: r.materialName,
        eventType: r.eventType,
        standardId: r.standardId,
        details: r.details,
      })),
      items: itemsRows.map(r => ({
        code: r.code,
        jobWorkId: r.jobWorkId,
        name: r.name,
        category: r.category,
        unit: r.unit || 'Pcs',
        unitWeightKg: r.unitWeightKg,
        rateBasis: r.rateBasis,
        defaultJobRate: r.defaultJobRate,
        defaultOwnRate: r.defaultOwnRate,
        pieceRate: r.pieceRate ?? 0,
        purchaseRate: r.purchaseRate ?? 0,
        standardId: r.standardId || undefined,
        linkedRawMaterialId: r.linkedRawMaterialId || undefined,
        linkedRawMaterial: r.linkedRawMaterial,
        ownershipType: r.ownershipType as ERPState['items'][number]['ownershipType'],
        customerScope: r.customerScope as ERPState['items'][number]['customerScope'],
        partyName: r.partyName,
        assignedEmployeeId: r.assignedEmployeeId || undefined,
        assignedEmployeeName: r.assignedEmployeeName || undefined,
        assignedMachine: r.assignedMachine || undefined,
      })),
      customers: customersRows.map(r => ({
        id: r.recordId,
        name: r.name,
        phone: r.phone,
        city: r.city,
        openingBalance: r.openingBalance,
      })),
      vendors: vendorsRows.map(r => ({
        id: r.recordId,
        name: r.name,
        category: r.category,
        phone: r.phone,
        openingBalance: r.openingBalance,
      })),
      accounts: accountsRows.map(r => ({
        id: r.recordId,
        name: r.name,
        type: r.type as 'Cash' | 'Bank',
        accountNo: r.accountNo,
        openingBalance: r.openingBalance,
      })),
      employees: employeesRows.map(r => ({
        id: r.recordId,
        name: r.name,
        role: r.role,
        machine: r.machine,
        wageType: r.wageType as ERPState['employees'][number]['wageType'],
        defaultRate: r.defaultRate,
        loanBalance: r.loanBalance,
      })),
      assets: assetsRows.map(r => ({
        id: r.recordId,
        name: r.name,
        category: r.category,
        purchaseDate: r.purchaseDate,
        purchaseValue: r.purchaseValue,
        locationSection: r.locationSection,
        serialOrCode: r.serialOrCode,
        status: r.status as ERPState['assets'][number]['status'],
        notes: r.notes || '',
      })),
      rawMaterials: rawMaterialsRows.map(r => ({
        id: r.recordId,
        name: r.name,
        category: r.category,
        standardId: r.standardId || undefined,
        materialId: r.materialId || undefined,
        ownershipType: r.ownershipType as ERPState['rawMaterials'][number]['ownershipType'],
        partyName: r.partyName,
        qty: r.qty,
        unit: r.unit,
        avgRate: r.avgRate,
        openingDate: r.openingDate || undefined,
      })),
      finishedGoods: finishedGoodsRows.map(r => ({
        id: r.recordId,
        itemCode: r.itemCode,
        itemName: r.itemName,
        ownershipType: r.ownershipType as ERPState['finishedGoods'][number]['ownershipType'],
        partyName: r.partyName,
        qty: r.qty,
        unitWeightKg: r.unitWeightKg,
        openingDate: r.openingDate || undefined,
      })),
      productions: productionsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        standardId: r.standardId || undefined,
        standardMaterial: r.standardMaterial || undefined,
        materialId: r.materialId || undefined,
        processType: r.processType || undefined,
        stdBatchBasisKg: r.stdBatchBasisKg ?? undefined,
        ownershipType: r.ownershipType as ERPState['productions'][number]['ownershipType'],
        partyName: r.partyName,
        rawMaterialId: r.rawMaterialId || undefined,
        rawMaterialName: r.rawMaterialName,
        itemCode: r.itemCode,
        itemName: r.itemName,
        qtyProduced: r.qtyProduced,
        unitWeightKg: r.unitWeightKg,
        rawUsedKg: r.rawUsedKg,
        finishedWeightKg: r.finishedWeightKg,
        wastageKg: r.wastageKg,
        wastagePct: r.wastagePct,
        stdWastagePct: r.stdWastagePct,
        furnaceOilUsed: r.furnaceOilUsed,
        stdFurnaceOil: r.stdFurnaceOil,
        lubeOilUsed: r.lubeOilUsed,
        stdLubeOil: r.stdLubeOil,
        crucibleUsedPcs: r.crucibleUsedPcs,
        stdCruciblePcs: r.stdCruciblePcs,
        linkedConsumablesUsed: parseJsonArray<NonNullable<ERPState['productions'][number]['linkedConsumablesUsed']>[number]>(
          r.linkedConsumablesUsedJson
        ),
        machine: r.machine,
        operatorName: r.operatorName,
        notes: r.notes,
      })),
      consumableAllocations: consumableAllocationsRows.map(r => ({
        id: r.recordId,
        entryDate: r.entryDate,
        periodFrom: r.periodFrom,
        periodTo: r.periodTo,
        poolId: r.poolId,
        poolName: r.poolName,
        materialId: r.materialId || undefined,
        unit: r.unit,
        qtyConsumed: r.qtyConsumed,
        unitRate: r.unitRate,
        totalCost: r.totalCost,
        standardIdFilter: r.standardIdFilter,
        allocationBasis: r.allocationBasis as ERPState['consumableAllocations'][number]['allocationBasis'],
        totalBasisWeightKg: r.totalBasisWeightKg,
        actualRatePerKg: r.actualRatePerKg,
        stdTargetPerKg: r.stdTargetPerKg ?? undefined,
        efficiencyVariancePct: r.efficiencyVariancePct ?? undefined,
        batchAllocations:
          parseJsonArray<ERPState['consumableAllocations'][number]['batchAllocations'][number]>(
            r.batchAllocationsJson
          ) || [],
        notes: r.notes,
      })),
      unitCosts: unitCostsRows.map(r => ({
        id: r.recordId,
        itemCode: r.itemCode,
        itemName: r.itemName,
        mode: r.mode,
        standardId: r.standardId || undefined,
        standardMaterial: r.standardMaterial || undefined,
        unitWeightKg: r.unitWeightKg,
        rawMetalRatePerKg: r.rawMetalRatePerKg,
        wastagePct: r.wastagePct,
        furnaceOilCostPerPc: r.furnaceOilCostPerPc,
        lubeOilCostPerPc: r.lubeOilCostPerPc,
        crucibleCostPerPc: r.crucibleCostPerPc,
        directLaborPerPc: r.directLaborPerPc,
        factoryOverheadPerPc: r.factoryOverheadPerPc,
        sellingRatePerPc: r.sellingRatePerPc,
      })),
      purchases: purchasesRows.map(r => ({
        id: r.recordId,
        date: r.date,
        ownershipType: r.ownershipType as ERPState['purchases'][number]['ownershipType'],
        category: r.category,
        vendorOrParty: r.vendorOrParty,
        rawMaterialId: r.rawMaterialId || undefined,
        standardId: r.standardId || undefined,
        materialId: r.materialId || undefined,
        materialName: r.materialName,
        qty: r.qty,
        unit: r.unit,
        rate: r.rate,
        totalAmount: r.totalAmount,
        paymentStatus: r.paymentStatus,
        accountId: r.accountId,
        notes: r.notes,
      })),
      sales: salesRows.map(r => ({
        id: r.recordId,
        date: r.date,
        entryType: r.entryType as 'Sale' | 'Return',
        saleMode: r.saleMode as 'Job-Work Labor' | 'Own Material Sale',
        ownershipType: r.ownershipType as ERPState['sales'][number]['ownershipType'],
        customerName: r.customerName,
        itemCode: r.itemCode,
        jobWorkId: r.jobWorkId || undefined,
        itemName: r.itemName,
        qty: r.qty,
        unitWeightKg: r.unitWeightKg,
        bookWeightKg: r.bookWeightKg,
        ourScaleWeightKg: r.ourScaleWeightKg,
        customerScaleWeightKg: r.customerScaleWeightKg,
        varianceKg: r.varianceKg,
        variancePct: r.variancePct,
        auditStatus: r.auditStatus,
        rateBasis: r.rateBasis,
        rate: r.rate,
        totalAmount: r.totalAmount,
        accountId: r.accountId || undefined,
        paymentMode: r.paymentMode || undefined,
        verifiedQty: r.verifiedQty ?? undefined,
        verifiedWeightVarianceKg: r.verifiedWeightVarianceKg ?? undefined,
        notes: r.notes,
      })),
      audits: auditsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        sourceRef: r.sourceRef,
        partyName: r.partyName,
        itemName: r.itemName,
        qtyDispatched: r.qtyDispatched,
        unitWeightKg: r.unitWeightKg,
        bookWeightKg: r.bookWeightKg,
        customerScaleWeightKg: r.customerScaleWeightKg,
        varianceKg: r.varianceKg,
        pieceCountVerified: r.pieceCountVerified,
        verifiedQty: r.verifiedQty ?? undefined,
        verifiedBookWeightKg: r.verifiedBookWeightKg ?? undefined,
        verifiedWeightVarianceKg: r.verifiedWeightVarianceKg ?? undefined,
        reasonCode: r.reasonCode,
        adjustmentTarget: r.adjustmentTarget,
        adjustmentQtyKg: r.adjustmentQtyKg,
        adjustmentQtyPcs: r.adjustmentQtyPcs ?? undefined,
        adjustmentMaterialId: r.adjustmentMaterialId || undefined,
        postingEffect: r.postingEffect || undefined,
        adjustmentPostedAt: r.adjustmentPostedAt || undefined,
        status: r.status as ERPState['audits'][number]['status'],
        reviewerNotes: r.reviewerNotes,
      })),
      reconciliations: reconciliationsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        standardId: r.standardId || undefined,
        standardMaterial: r.standardMaterial || undefined,
        materialId: r.materialId,
        materialName: r.materialName,
        unit: r.unit,
        bookStock: r.bookStock,
        physicalStock: r.physicalStock,
        varianceQty: r.varianceQty,
        rate: r.rate,
        varianceValue: r.varianceValue,
        reason: r.reason,
        postedBy: r.postedBy,
      })),
      consumptionFlags: consumptionFlagsRows.map(r => ({
        id: r.recordId,
        recId: r.recId,
        date: r.date,
        standardId: r.standardId || undefined,
        materialId: r.materialId,
        materialName: r.materialName,
        unit: r.unit,
        varianceQty: r.varianceQty,
        currentDefaultRate: r.currentDefaultRate,
        suggestedLiveRate: r.suggestedLiveRate,
        rateLabel: r.rateLabel,
        reason: r.reason,
        status: r.status as ERPState['consumptionFlags'][number]['status'],
        resolvedAt: r.resolvedAt,
      })),
      itemWeightFlags: itemWeightFlagsRows.map(r => ({
        id: r.recordId,
        auditId: r.auditId,
        sourceRef: r.sourceRef,
        date: r.date,
        itemCode: r.itemCode,
        itemName: r.itemName,
        currentUnitWeightKg: r.currentUnitWeightKg,
        suggestedUnitWeightKg: r.suggestedUnitWeightKg,
        verifiedQty: r.verifiedQty,
        customerScaleWeightKg: r.customerScaleWeightKg,
        varianceKg: r.varianceKg,
        adjustmentKg: r.adjustmentKg,
        rawMaterialName: r.rawMaterialName,
        status: r.status as ERPState['itemWeightFlags'][number]['status'],
        resolvedAt: r.resolvedAt,
      })),
      expenseCategories: expenseCategoriesRows.map(r => ({
        id: r.recordId,
        name: r.name,
        expenseType:
          r.expenseType === 'Utilities' || r.expenseType === 'General' ? r.expenseType : undefined,
        defaultAllocationType: r.defaultAllocationType,
        defaultCostCenter: r.defaultCostCenter,
        notes: r.notes || '',
      })),
      expenses: expensesRows.map(r => ({
        id: r.recordId,
        date: r.date,
        periodFrom: r.periodFrom || undefined,
        periodTo: r.periodTo || undefined,
        expenseType:
          r.expenseType === 'General' ||
          r.expenseType === 'Utilities' ||
          r.expenseType === 'Consumable Consumption' ||
          r.expenseType === 'Wastage Expense'
            ? r.expenseType
            : undefined,
        isAllocatedToProduction:
          typeof r.isAllocatedToProduction === 'boolean' ? r.isAllocatedToProduction : undefined,
        category: r.category,
        description: r.description,
        allocationType: r.allocationType,
        allocationBasis: r.allocationBasis || undefined,
        standardIdFilter: r.standardIdFilter || undefined,
        machineSection: r.machineSection,
        amount: r.amount,
        accountId: r.accountId,
        consumablePoolId: r.consumablePoolId || undefined,
        consumablePoolName: r.consumablePoolName || undefined,
        consumableQty: r.consumableQty ?? undefined,
        consumableUnit: r.consumableUnit || undefined,
        consumableRate: r.consumableRate ?? undefined,
        targetPartyPoolId: r.targetPartyPoolId || undefined,
        targetPartyPoolName: r.targetPartyPoolName || undefined,
      })),
      payrolls: payrollsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        machine: r.machine,
        wageType: r.wageType,
        sourceModule: r.sourceModule || undefined,
        batchRef: r.batchRef,
        itemCode: r.itemCode || undefined,
        itemName: r.itemName || undefined,
        qtyOrDays: r.qtyOrDays,
        rate: r.rate,
        grossWages: r.grossWages,
        advanceDeduction: r.advanceDeduction,
        netPayable: r.netPayable,
        paymentStatus: r.paymentStatus as 'Paid' | 'Pending Approval',
        accountId: r.accountId,
      })),
      receipts: receiptsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        customerName: r.customerName,
        amount: r.amount,
        accountId: r.accountId,
        mode: r.mode,
        reference: r.reference,
        notes: r.notes,
      })),
      payments: paymentsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        vendorName: r.vendorName,
        amount: r.amount,
        accountId: r.accountId,
        mode: r.mode,
        reference: r.reference,
        notes: r.notes,
      })),
      adjustments: adjustmentsRows.map(r => ({
        id: r.recordId,
        date: r.date,
        timestamp: r.timestamp,
        entryKind: r.entryKind as ERPState['adjustments'][number]['entryKind'],
        targetModule: r.targetModule,
        targetRef: r.targetRef,
        targetLabel: r.targetLabel,
        direction: r.direction as ERPState['adjustments'][number]['direction'],
        qtyDelta: r.qtyDelta,
        unit: r.unit,
        amountDelta: r.amountDelta,
        reason: r.reason,
        snapshotSummary: r.snapshotSummary,
        postedBy: r.postedBy,
      })),
    };

      return {
        exists: true,
        state: normalizeState(assembled),
        originalState: null,
        sheetsMeta: {
          spreadsheetId: workspace.sheetsSpreadsheetId || null,
          lastBackupAt: workspace.sheetsLastBackupAt || null,
        },
      };
    });
  } catch (error) {
    console.warn('[AI Studio] Falling back to local ERP workspace on load:', error);
    const entry = getMemoryWorkspace(uid);
    return {
      exists: entry.exists,
      state: entry.state ? normalizeState(entry.state) : null,
      originalState: entry.originalState ? normalizeState(entry.originalState) : null,
      sheetsMeta: { ...entry.sheetsMeta },
    };
  }
}

export async function updateUserSheetsMeta(
  uid: string,
  email: string,
  spreadsheetId: string | null,
  lastBackupAt: string | null,
  bizId = 'default',
): Promise<SheetsMeta> {
  const cleanBiz = normalizeBizId(bizId);
  const cleanId = spreadsheetId ? String(spreadsheetId).trim() : null;
  const cleanBackupAt = lastBackupAt ? String(lastBackupAt).trim() : null;

  if (!isDatabaseConfigured || cleanBiz !== 'default') {
    const entry = getMemoryWorkspace(getWorkspaceStorageKey(uid, cleanBiz));
    entry.sheetsMeta = { spreadsheetId: cleanId, lastBackupAt: cleanBackupAt };
    persistLocalStore();
    return { ...entry.sheetsMeta };
  }

  try {
    const user = await getOrCreateUser(uid, email);
    await db
      .insert(erpWorkspaces)
      .values({
        userId: user.id,
        isBlankInitialized: false,
        sheetsSpreadsheetId: cleanId,
        sheetsLastBackupAt: cleanBackupAt,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: erpWorkspaces.userId,
        set: {
          sheetsSpreadsheetId: cleanId,
          sheetsLastBackupAt: cleanBackupAt,
          updatedAt: new Date(),
        },
      });
    return { spreadsheetId: cleanId, lastBackupAt: cleanBackupAt };
  } catch (error) {
    console.warn('[AI Studio] Falling back to local Sheets metadata:', error);
    const entry = getMemoryWorkspace(uid);
    entry.sheetsMeta = { spreadsheetId: cleanId, lastBackupAt: cleanBackupAt };
    persistLocalStore();
    return { ...entry.sheetsMeta };
  }
}

async function replaceCollection<T extends { userId: number }>(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  table: any,
  userId: number,
  rows: T[],
) {
  await tx.delete(table).where(eq(table.userId, userId));
  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    await tx.insert(table).values(rows.slice(i, i + chunkSize));
  }
}

export async function saveUserERPState(
  uid: string,
  email: string,
  rawState: Partial<ERPState>,
  bizId = 'default',
): Promise<ERPState> {
  const cleanBiz = normalizeBizId(bizId);
  const clean = normalizeState(rawState);

  if (!isDatabaseConfigured || cleanBiz !== 'default') {
    const entry = getMemoryWorkspace(getWorkspaceStorageKey(uid, cleanBiz));
    entry.exists = true;
    entry.state = clean;
    persistLocalStore();
    return clean;
  }

  try {
    const user = await getOrCreateUser(uid, email);

    await withDbRetry(async () => {
      await db.transaction(async tx => {
        await tx
          .insert(erpWorkspaces)
          .values({
            userId: user.id,
            isBlankInitialized: Boolean(clean.isBlankInitialized),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: erpWorkspaces.userId,
            set: {
              isBlankInitialized: Boolean(clean.isBlankInitialized),
              updatedAt: new Date(),
            },
          });

      await replaceCollection(
        tx,
        erpMaterials,
        user.id,
        clean.materials.map(m => ({
          userId: user.id,
          recordId: String(m.id || ''),
          name: String(m.name || ''),
          materialType: m.kind === 'Consumable' ? 'Consumable' : 'Raw Material',
          unit: String(m.unit || (m.kind === 'Consumable' ? 'Ltr' : 'KG')),
        })),
      );

      await replaceCollection(
        tx,
        erpStandards,
        user.id,
        clean.standards.map(s => ({
          userId: user.id,
          recordId: String(s.id || ''),
          materialId: s.materialId || null,
          material: String(s.material || ''),
          processType: String(s.processType || ''),
          isDefault: Boolean(s.isDefault),
          batchBasisKg: toFiniteNumber(s.batchBasisKg),
          wastagePct: toFiniteNumber(s.wastagePct),
          furnaceOilLtr: toFiniteNumber(s.furnaceOilLtr),
          lubeOilLtr: toFiniteNumber(s.lubeOilLtr),
          crucibleLifeKg: toFiniteNumber(s.crucibleLifeKg),
          linkedConsumablesJson:
            Array.isArray(s.linkedConsumables) && s.linkedConsumables.length > 0
              ? JSON.stringify(s.linkedConsumables)
              : null,
          notes: String(s.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpStandardLogs,
        user.id,
        clean.standardLogs.map(l => ({
          userId: user.id,
          recordId: String(l.id || ''),
          date: String(l.date || ''),
          timestamp: String(l.timestamp || ''),
          action: String(l.action || ''),
          standardId: String(l.standardId || ''),
          materialId: l.materialId || null,
          material: String(l.material || ''),
          processType: l.processType || null,
          changeSummary: String(l.changeSummary || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpMaterialHistory,
        user.id,
        clean.materialHistory.map(h => ({
          userId: user.id,
          recordId: String(h.id || ''),
          date: String(h.date || ''),
          timestamp: String(h.timestamp || ''),
          materialId: String(h.materialId || ''),
          materialName: String(h.materialName || ''),
          eventType: String(h.eventType || ''),
          standardId: String(h.standardId || ''),
          details: String(h.details || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpItems,
        user.id,
        clean.items.map(it => ({
          userId: user.id,
          code: String(it.code || ''),
          jobWorkId: String(it.jobWorkId || ''),
          name: String(it.name || ''),
          category: String(it.category || ''),
          unit: it.unit || 'Pcs',
          unitWeightKg: toFiniteNumber(it.unitWeightKg),
          rateBasis: String(it.rateBasis || ''),
          defaultJobRate: toFiniteNumber(it.defaultJobRate),
          defaultOwnRate: toFiniteNumber(it.defaultOwnRate),
          pieceRate: toFiniteNumber(it.pieceRate),
          purchaseRate: toFiniteNumber(it.purchaseRate),
          standardId: it.standardId || null,
          linkedRawMaterialId: it.linkedRawMaterialId || null,
          linkedRawMaterial: String(it.linkedRawMaterial || ''),
          ownershipType: String(it.ownershipType || ''),
          customerScope: String(it.customerScope || ''),
          partyName: String(it.partyName || ''),
          assignedEmployeeId: it.assignedEmployeeId || null,
          assignedEmployeeName: it.assignedEmployeeName || null,
          assignedMachine: it.assignedMachine || null,
        })),
      );

      await replaceCollection(
        tx,
        erpCustomers,
        user.id,
        clean.customers.map(c => ({
          userId: user.id,
          recordId: String(c.id || ''),
          name: String(c.name || ''),
          phone: String(c.phone || ''),
          city: String(c.city || ''),
          openingBalance: Number(c.openingBalance) || 0,
        })),
      );

      await replaceCollection(
        tx,
        erpVendors,
        user.id,
        clean.vendors.map(v => ({
          userId: user.id,
          recordId: String(v.id || ''),
          name: String(v.name || ''),
          category: String(v.category || ''),
          phone: String(v.phone || ''),
          openingBalance: Number(v.openingBalance) || 0,
        })),
      );

      await replaceCollection(
        tx,
        erpAccounts,
        user.id,
        clean.accounts.map(a => ({
          userId: user.id,
          recordId: String(a.id || ''),
          name: String(a.name || ''),
          type: String(a.type || 'Bank'),
          accountNo: String(a.accountNo || ''),
          openingBalance: Number(a.openingBalance) || 0,
        })),
      );

      await replaceCollection(
        tx,
        erpEmployees,
        user.id,
        clean.employees.map(e => ({
          userId: user.id,
          recordId: String(e.id || ''),
          name: String(e.name || ''),
          role: String(e.role || ''),
          machine: String(e.machine || ''),
          wageType: String(e.wageType || ''),
          defaultRate: Number(e.defaultRate) || 0,
          loanBalance: Number(e.loanBalance) || 0,
        })),
      );

      await replaceCollection(
        tx,
        erpAssets,
        user.id,
        clean.assets.map(a => ({
          userId: user.id,
          recordId: String(a.id || ''),
          name: String(a.name || ''),
          category: String(a.category || ''),
          purchaseDate: String(a.purchaseDate || ''),
          purchaseValue: Number(a.purchaseValue) || 0,
          locationSection: String(a.locationSection || ''),
          serialOrCode: String(a.serialOrCode || ''),
          status: String(a.status || 'Active'),
          notes: a.notes || '',
        })),
      );

      await replaceCollection(
        tx,
        erpRawMaterials,
        user.id,
        clean.rawMaterials.map(r => ({
          userId: user.id,
          recordId: String(r.id || ''),
          name: String(r.name || ''),
          category: String(r.category || ''),
          standardId: r.standardId || null,
          materialId: r.materialId || null,
          ownershipType: String(r.ownershipType || ''),
          partyName: String(r.partyName || ''),
          qty: Number(r.qty) || 0,
          unit: String(r.unit || ''),
          avgRate: Number(r.avgRate) || 0,
          openingDate: r.openingDate || null,
        })),
      );

      await replaceCollection(
        tx,
        erpFinishedGoods,
        user.id,
        clean.finishedGoods.map(f => ({
          userId: user.id,
          recordId: String(f.id || ''),
          itemCode: String(f.itemCode || ''),
          itemName: String(f.itemName || ''),
          ownershipType: String(f.ownershipType || ''),
          partyName: String(f.partyName || ''),
          qty: Number(f.qty) || 0,
          unitWeightKg: Number(f.unitWeightKg) || 0,
          openingDate: f.openingDate || null,
        })),
      );

      await replaceCollection(
        tx,
        erpProductions,
        user.id,
        clean.productions.map(p => ({
          userId: user.id,
          recordId: String(p.id || ''),
          date: String(p.date || ''),
          standardId: p.standardId || null,
          standardMaterial: p.standardMaterial || null,
          materialId: p.materialId || null,
          processType: p.processType || null,
          stdBatchBasisKg: toNullableFiniteNumber(p.stdBatchBasisKg),
          ownershipType: String(p.ownershipType || ''),
          partyName: String(p.partyName || ''),
          rawMaterialId: p.rawMaterialId || null,
          rawMaterialName: String(p.rawMaterialName || ''),
          itemCode: String(p.itemCode || ''),
          itemName: String(p.itemName || ''),
          qtyProduced: toFiniteNumber(p.qtyProduced),
          unitWeightKg: toFiniteNumber(p.unitWeightKg),
          rawUsedKg: toFiniteNumber(p.rawUsedKg),
          finishedWeightKg: toFiniteNumber(p.finishedWeightKg),
          wastageKg: toFiniteNumber(p.wastageKg),
          wastagePct: toFiniteNumber(p.wastagePct),
          stdWastagePct: toFiniteNumber(p.stdWastagePct),
          furnaceOilUsed: toFiniteNumber(p.furnaceOilUsed),
          stdFurnaceOil: toFiniteNumber(p.stdFurnaceOil),
          lubeOilUsed: toFiniteNumber(p.lubeOilUsed),
          stdLubeOil: toFiniteNumber(p.stdLubeOil),
          crucibleUsedPcs: toFiniteNumber(p.crucibleUsedPcs),
          stdCruciblePcs: toFiniteNumber(p.stdCruciblePcs),
          linkedConsumablesUsedJson:
            Array.isArray(p.linkedConsumablesUsed) && p.linkedConsumablesUsed.length > 0
              ? JSON.stringify(p.linkedConsumablesUsed)
              : null,
          machine: String(p.machine || ''),
          operatorName: String(p.operatorName || ''),
          notes: String(p.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpConsumableAllocations,
        user.id,
        clean.consumableAllocations.map(a => ({
          userId: user.id,
          recordId: String(a.id || ''),
          entryDate: String(a.entryDate || ''),
          periodFrom: String(a.periodFrom || ''),
          periodTo: String(a.periodTo || ''),
          poolId: String(a.poolId || ''),
          poolName: String(a.poolName || ''),
          materialId: a.materialId || null,
          unit: String(a.unit || 'Ltr'),
          qtyConsumed: toFiniteNumber(a.qtyConsumed),
          unitRate: toFiniteNumber(a.unitRate),
          totalCost: toFiniteNumber(a.totalCost),
          standardIdFilter: String(a.standardIdFilter || 'All'),
          allocationBasis: String(a.allocationBasis || 'Finished Weight (kg)'),
          totalBasisWeightKg: toFiniteNumber(a.totalBasisWeightKg),
          actualRatePerKg: toFiniteNumber(a.actualRatePerKg),
          stdTargetPerKg: toNullableFiniteNumber(a.stdTargetPerKg),
          efficiencyVariancePct: toNullableFiniteNumber(a.efficiencyVariancePct),
          batchAllocationsJson:
            Array.isArray(a.batchAllocations) && a.batchAllocations.length > 0
              ? JSON.stringify(a.batchAllocations)
              : null,
          notes: String(a.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpUnitCosts,
        user.id,
        clean.unitCosts.map(u => ({
          userId: user.id,
          recordId: String(u.id || ''),
          itemCode: String(u.itemCode || ''),
          itemName: String(u.itemName || ''),
          mode: String(u.mode || ''),
          standardId: u.standardId || null,
          standardMaterial: u.standardMaterial || null,
          unitWeightKg: Number(u.unitWeightKg) || 0,
          rawMetalRatePerKg: Number(u.rawMetalRatePerKg) || 0,
          wastagePct: Number(u.wastagePct) || 0,
          furnaceOilCostPerPc: Number(u.furnaceOilCostPerPc) || 0,
          lubeOilCostPerPc: Number(u.lubeOilCostPerPc) || 0,
          crucibleCostPerPc: Number(u.crucibleCostPerPc) || 0,
          directLaborPerPc: Number(u.directLaborPerPc) || 0,
          factoryOverheadPerPc: Number(u.factoryOverheadPerPc) || 0,
          sellingRatePerPc: Number(u.sellingRatePerPc) || 0,
        })),
      );

      await replaceCollection(
        tx,
        erpPurchases,
        user.id,
        clean.purchases.map(p => ({
          userId: user.id,
          recordId: String(p.id || ''),
          date: String(p.date || ''),
          ownershipType: String(p.ownershipType || ''),
          category: String(p.category || ''),
          vendorOrParty: String(p.vendorOrParty || ''),
          rawMaterialId: p.rawMaterialId || null,
          standardId: p.standardId || null,
          materialId: p.materialId || null,
          materialName: String(p.materialName || ''),
          qty: Number(p.qty) || 0,
          unit: String(p.unit || ''),
          rate: Number(p.rate) || 0,
          totalAmount: Number(p.totalAmount) || 0,
          paymentStatus: String(p.paymentStatus || ''),
          accountId: String(p.accountId || ''),
          notes: String(p.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpSales,
        user.id,
        clean.sales.map(s => ({
          userId: user.id,
          recordId: String(s.id || ''),
          date: String(s.date || ''),
          entryType: String(s.entryType || 'Sale'),
          saleMode: String(s.saleMode || ''),
          ownershipType: String(s.ownershipType || ''),
          customerName: String(s.customerName || ''),
          itemCode: String(s.itemCode || ''),
          jobWorkId: s.jobWorkId || null,
          itemName: String(s.itemName || ''),
          qty: Number(s.qty) || 0,
          unitWeightKg: Number(s.unitWeightKg) || 0,
          bookWeightKg: Number(s.bookWeightKg) || 0,
          ourScaleWeightKg: Number(s.ourScaleWeightKg) || 0,
          customerScaleWeightKg: Number(s.customerScaleWeightKg) || 0,
          varianceKg: Number(s.varianceKg) || 0,
          variancePct: Number(s.variancePct) || 0,
          auditStatus: String(s.auditStatus || ''),
          rateBasis: String(s.rateBasis || ''),
          rate: Number(s.rate) || 0,
          totalAmount: Number(s.totalAmount) || 0,
          accountId: s.accountId || null,
          paymentMode: s.paymentMode || null,
          verifiedQty: toNullableFiniteNumber(s.verifiedQty),
          verifiedWeightVarianceKg: toNullableFiniteNumber(s.verifiedWeightVarianceKg),
          notes: String(s.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpAudits,
        user.id,
        clean.audits.map(a => ({
          userId: user.id,
          recordId: String(a.id || ''),
          date: String(a.date || ''),
          sourceRef: String(a.sourceRef || ''),
          partyName: String(a.partyName || ''),
          itemName: String(a.itemName || ''),
          qtyDispatched: toFiniteNumber(a.qtyDispatched),
          unitWeightKg: toFiniteNumber(a.unitWeightKg),
          bookWeightKg: toFiniteNumber(a.bookWeightKg),
          customerScaleWeightKg: toFiniteNumber(a.customerScaleWeightKg),
          varianceKg: toFiniteNumber(a.varianceKg),
          pieceCountVerified: String(a.pieceCountVerified || ''),
          verifiedQty: toNullableFiniteNumber(a.verifiedQty),
          verifiedBookWeightKg: toNullableFiniteNumber(a.verifiedBookWeightKg),
          verifiedWeightVarianceKg: toNullableFiniteNumber(a.verifiedWeightVarianceKg),
          reasonCode: String(a.reasonCode || ''),
          adjustmentTarget: String(a.adjustmentTarget || ''),
          adjustmentQtyKg: toFiniteNumber(a.adjustmentQtyKg),
          adjustmentQtyPcs: toNullableFiniteNumber(a.adjustmentQtyPcs),
          adjustmentMaterialId: a.adjustmentMaterialId || null,
          postingEffect: a.postingEffect || null,
          adjustmentPostedAt: a.adjustmentPostedAt || null,
          status: String(a.status || 'Open Investigation'),
          reviewerNotes: String(a.reviewerNotes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpReconciliations,
        user.id,
        clean.reconciliations.map(r => ({
          userId: user.id,
          recordId: String(r.id || ''),
          date: String(r.date || ''),
          standardId: r.standardId || null,
          standardMaterial: r.standardMaterial || null,
          materialId: String(r.materialId || ''),
          materialName: String(r.materialName || ''),
          unit: String(r.unit || ''),
          bookStock: Number(r.bookStock) || 0,
          physicalStock: Number(r.physicalStock) || 0,
          varianceQty: Number(r.varianceQty) || 0,
          rate: Number(r.rate) || 0,
          varianceValue: Number(r.varianceValue) || 0,
          reason: String(r.reason || ''),
          postedBy: String(r.postedBy || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpConsumptionFlags,
        user.id,
        clean.consumptionFlags.map(f => ({
          userId: user.id,
          recordId: String(f.id || ''),
          recId: String(f.recId || ''),
          date: String(f.date || ''),
          standardId: f.standardId || null,
          materialId: String(f.materialId || ''),
          materialName: String(f.materialName || ''),
          unit: String(f.unit || ''),
          varianceQty: Number(f.varianceQty) || 0,
          currentDefaultRate: Number(f.currentDefaultRate) || 0,
          suggestedLiveRate: Number(f.suggestedLiveRate) || 0,
          rateLabel: String(f.rateLabel || ''),
          reason: String(f.reason || ''),
          status: String(f.status || 'Pending'),
          resolvedAt: String(f.resolvedAt || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpItemWeightFlags,
        user.id,
        clean.itemWeightFlags.map(f => ({
          userId: user.id,
          recordId: String(f.id || ''),
          auditId: String(f.auditId || ''),
          sourceRef: String(f.sourceRef || ''),
          date: String(f.date || ''),
          itemCode: String(f.itemCode || ''),
          itemName: String(f.itemName || ''),
          currentUnitWeightKg: Number(f.currentUnitWeightKg) || 0,
          suggestedUnitWeightKg: Number(f.suggestedUnitWeightKg) || 0,
          verifiedQty: Number(f.verifiedQty) || 0,
          customerScaleWeightKg: Number(f.customerScaleWeightKg) || 0,
          varianceKg: Number(f.varianceKg) || 0,
          adjustmentKg: Number(f.adjustmentKg) || 0,
          rawMaterialName: String(f.rawMaterialName || ''),
          status: String(f.status || 'Pending'),
          resolvedAt: String(f.resolvedAt || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpExpenseCategories,
        user.id,
        clean.expenseCategories.map(c => ({
          userId: user.id,
          recordId: String(c.id || ''),
          name: String(c.name || ''),
          expenseType: c.expenseType || null,
          defaultAllocationType: String(c.defaultAllocationType || ''),
          defaultCostCenter: String(c.defaultCostCenter || ''),
          notes: c.notes || '',
        })),
      );

      await replaceCollection(
        tx,
        erpExpenses,
        user.id,
        clean.expenses.map(ex => ({
          userId: user.id,
          recordId: String(ex.id || ''),
          date: String(ex.date || ''),
          periodFrom: ex.periodFrom || null,
          periodTo: ex.periodTo || null,
          expenseType: ex.expenseType || null,
          isAllocatedToProduction:
            typeof ex.isAllocatedToProduction === 'boolean' ? ex.isAllocatedToProduction : null,
          category: String(ex.category || ''),
          description: String(ex.description || ''),
          allocationType: String(ex.allocationType || ''),
          allocationBasis: ex.allocationBasis || null,
          standardIdFilter: ex.standardIdFilter || null,
          machineSection: String(ex.machineSection || ''),
          amount: Number(ex.amount) || 0,
          accountId: String(ex.accountId || ''),
          consumablePoolId: ex.consumablePoolId || null,
          consumablePoolName: ex.consumablePoolName || null,
          consumableQty: typeof ex.consumableQty === 'number' ? ex.consumableQty : null,
          consumableUnit: ex.consumableUnit || null,
          consumableRate: typeof ex.consumableRate === 'number' ? ex.consumableRate : null,
          targetPartyPoolId: ex.targetPartyPoolId || null,
          targetPartyPoolName: ex.targetPartyPoolName || null,
        })),
      );

      await replaceCollection(
        tx,
        erpPayrolls,
        user.id,
        clean.payrolls.map(p => ({
          userId: user.id,
          recordId: String(p.id || ''),
          date: String(p.date || ''),
          employeeId: String(p.employeeId || ''),
          employeeName: String(p.employeeName || ''),
          machine: String(p.machine || ''),
          wageType: String(p.wageType || ''),
          sourceModule: p.sourceModule || null,
          batchRef: String(p.batchRef || ''),
          itemCode: p.itemCode || null,
          itemName: p.itemName || null,
          qtyOrDays: Number(p.qtyOrDays) || 0,
          rate: Number(p.rate) || 0,
          grossWages: Number(p.grossWages) || 0,
          advanceDeduction: Number(p.advanceDeduction) || 0,
          netPayable: Number(p.netPayable) || 0,
          paymentStatus: String(p.paymentStatus || 'Paid'),
          accountId: String(p.accountId || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpReceipts,
        user.id,
        clean.receipts.map(r => ({
          userId: user.id,
          recordId: String(r.id || ''),
          date: String(r.date || ''),
          customerName: String(r.customerName || ''),
          amount: Number(r.amount) || 0,
          accountId: String(r.accountId || ''),
          mode: String(r.mode || ''),
          reference: String(r.reference || ''),
          notes: String(r.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpPayments,
        user.id,
        clean.payments.map(p => ({
          userId: user.id,
          recordId: String(p.id || ''),
          date: String(p.date || ''),
          vendorName: String(p.vendorName || ''),
          amount: Number(p.amount) || 0,
          accountId: String(p.accountId || ''),
          mode: String(p.mode || ''),
          reference: String(p.reference || ''),
          notes: String(p.notes || ''),
        })),
      );

      await replaceCollection(
        tx,
        erpAdjustments,
        user.id,
        clean.adjustments.map(a => ({
          userId: user.id,
          recordId: String(a.id || ''),
          date: String(a.date || ''),
          timestamp: String(a.timestamp || ''),
          entryKind: String(a.entryKind || ''),
          targetModule: String(a.targetModule || ''),
          targetRef: String(a.targetRef || ''),
          targetLabel: String(a.targetLabel || ''),
          direction: String(a.direction || ''),
          qtyDelta: toFiniteNumber(a.qtyDelta),
          unit: String(a.unit || ''),
          amountDelta: toFiniteNumber(a.amountDelta),
          reason: String(a.reason || ''),
          snapshotSummary: String(a.snapshotSummary || ''),
          postedBy: String(a.postedBy || ''),
        })),
      );
      });
    });

    return clean;
  } catch (error) {
    console.warn('[AI Studio] Falling back to local ERP state on save:', error);
    const entry = getMemoryWorkspace(uid);
    entry.exists = true;
    entry.state = clean;
    persistLocalStore();
    return clean;
  }
}
