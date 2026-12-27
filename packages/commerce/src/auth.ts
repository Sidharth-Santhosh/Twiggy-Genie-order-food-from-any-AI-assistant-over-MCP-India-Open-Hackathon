import crypto from 'node:crypto';
import type { DatabaseClient } from '@twiggy/database';
import {
  ALLOWED_DIETS,
  CITY_COORDINATES,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  type DietType,
  type UserProfile,
} from '@twiggy/shared';
import { z } from 'zod';
import { sendWelcomeEmail, type EmailSender } from './email.js';
import { CommerceError } from './errors.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  default_budget: number | null;
  is_eval_user: boolean;
  created_at: string | Date;
}

interface JwtPayload {
  sub: string;
  jti: string;
  email: string;
  iat: number;
  exp: number;
}

const DEV_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set to at least 16 characters in production.');
  }
  return process.env.JWT_SECRET?.trim() || DEV_FALLBACK_SECRET;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signJwt(payload: JwtPayload): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(signature)}`;
}

function verifyJwt(token: string): JwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new CommerceError(401, 'INVALID_TOKEN', 'Malformed authentication token.');
  }
  const [header, body, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest()
  );
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new CommerceError(401, 'INVALID_TOKEN', 'Invalid token signature.');
  }
  const decoded = JSON.parse(base64UrlDecode(body)) as JwtPayload;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!decoded.exp || decoded.exp <= nowSec) {
    throw new CommerceError(401, 'TOKEN_EXPIRED', 'Authentication token has expired.');
  }
  return decoded;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function mapUserRow(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city: row.city,
    lat: Number(row.lat),
    lng: Number(row.lng),
    diet: row.diet,
    allergens: row.allergens ?? [],
    default_budget: row.default_budget !== null ? Number(row.default_budget) : null,
    is_eval_user: Boolean(row.is_eval_user),
    created_at: new Date(row.created_at).toISOString(),
  };
}

async function issueUserToken(
  db: DatabaseClient,
  user: UserProfile,
  label = 'session'
): Promise<{ token: string; expires_at: string; jti: string }> {
  const ttlHours = Math.max(1, Number(process.env.JWT_EXPIRES_IN_HOURS || 24));
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlHours * 3600;
  const expiresAt = new Date(expSec * 1000).toISOString();
  const jti = crypto.randomUUID();

  await db.query(
    `INSERT INTO auth_tokens (jti, user_id, label, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [jti, user.id, label, expiresAt]
  );

  const token = signJwt({
    sub: user.id,
    jti,
    email: user.email,
    iat: nowSec,
    exp: expSec,
  });

  return { token, expires_at: expiresAt, jti };
}

export const PASSWORD_POLICY_RULES = [
  {
    key: 'length',
    message: 'Password must be at least 6 characters long.',
    test: (pw: string) => pw.length >= 6,
  },
  {
    key: 'uppercase',
    message: 'Password must contain at least 1 uppercase letter.',
    test: (pw: string) => /[A-Z]/.test(pw),
  },
  {
    key: 'number',
    message: 'Password must contain at least 1 number.',
    test: (pw: string) => /[0-9]/.test(pw),
  },
  {
    key: 'special',
    message: 'Password must contain at least 1 special character.',
    test: (pw: string) => /[^A-Za-z0-9\s]/.test(pw),
  },
] as const;

export const SignupPasswordSchema = z.string().superRefine((password, ctx) => {
  for (const rule of PASSWORD_POLICY_RULES) {
    if (!rule.test(password)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: rule.message,
      });
    }
  }
});

export const SignupSchema = z.object({
  email: z.string().email(),
  password: SignupPasswordSchema,
  name: z.string().min(1).max(100),
  city: z.string().optional().default('Bengaluru'),
  address: z.string().optional(),
  diet: z.enum(ALLOWED_DIETS).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  default_budget: z.number().int().positive().nullable().optional().default(null),
});

export async function signupUser(
  db: DatabaseClient,
  rawInput: z.input<typeof SignupSchema>,
  options?: { waitForEmail?: boolean; emailSender?: EmailSender }
): Promise<{ user: UserProfile; token: string; expires_at: string; welcome_email_queued: boolean }> {
  const input = SignupSchema.parse(rawInput);
  const email = input.email.trim().toLowerCase();

  const existing = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    throw new CommerceError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const city = normalizeCity(input.city);
  const coords = CITY_COORDINATES[city];
  const userId = crypto.randomUUID();
  const allergens = normalizeAllergens(input.allergens);
  const diet = normalizeDiet(input.diet);
  const address = input.address?.trim() || coords.defaultAddress;
  const passwordHash = hashPassword(input.password);

  const inserted = await db.query<UserRow>(
    `INSERT INTO users (id, email, password_hash, name, address, city, lat, lng, diet, allergens, default_budget, is_eval_user)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)
     RETURNING *`,
    [
      userId,
      email,
      passwordHash,
      input.name.trim(),
      address,
      city,
      coords.lat,
      coords.lng,
      diet,
      allergens,
      input.default_budget ?? null,
    ]
  );

  const user = mapUserRow(inserted.rows[0]);
  const issued = await issueUserToken(db, user, 'web-signup');
  const mailPromise = sendWelcomeEmail(db, user, {
    signupMethod: 'email',
    sender: options?.emailSender,
  }).catch(() => null);
  if (options?.waitForEmail) {
    await mailPromise;
  } else {
    void mailPromise;
  }
  return { user, token: issued.token, expires_at: issued.expires_at, welcome_email_queued: true };
}

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function loginUser(
  db: DatabaseClient,
  rawInput: z.input<typeof LoginSchema>
): Promise<{ user: UserProfile; token: string; expires_at: string }> {
  const input = LoginSchema.parse(rawInput);
  const email = input.email.trim().toLowerCase();

  const res = await db.query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  if (res.rows.length === 0) {
    throw new CommerceError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const row = res.rows[0];
  if (!verifyPassword(input.password, row.password_hash)) {
    throw new CommerceError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const user = mapUserRow(row);
  const issued = await issueUserToken(db, user, 'web-login');
  return { user, token: issued.token, expires_at: issued.expires_at };
}

export const SupabaseLoginSchema = z.object({
  access_token: z.string().min(10),
});

interface SupabaseAuthUserResponse {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
  };
}

export async function loginWithSupabaseToken(
  db: DatabaseClient,
  rawInput: z.input<typeof SupabaseLoginSchema>,
  options?: { fetcher?: typeof fetch; waitForEmail?: boolean; emailSender?: EmailSender }
): Promise<{
  user: UserProfile;
  token: string;
  expires_at: string;
  is_new_user: boolean;
  welcome_email_queued: boolean;
}> {
  const input = SupabaseLoginSchema.parse(rawInput);
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

  if (!supabaseUrl) {
    throw new CommerceError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'SUPABASE_URL is not configured on the backend to verify Google OAuth sessions.'
    );
  }

  const doFetch = options?.fetcher ?? fetch;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${input.access_token}`,
  };
  if (supabaseAnonKey) {
    headers.apikey = supabaseAnonKey;
  }

  const res = await doFetch(`${supabaseUrl}/auth/v1/user`, { headers });
  if (!res.ok) {
    throw new CommerceError(
      401,
      'INVALID_SUPABASE_TOKEN',
      'Google / Supabase session could not be verified. Please sign in again.'
    );
  }

  const sbUser = (await res.json()) as SupabaseAuthUserResponse;
  const email = sbUser.email?.trim().toLowerCase();
  if (!email) {
    throw new CommerceError(
      400,
      'EMAIL_REQUIRED',
      'Google account did not return a verified email address.'
    );
  }

  const existing = await db.query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  let user: UserProfile;
  let isNewUser = false;

  if (existing.rows.length > 0) {
    user = mapUserRow(existing.rows[0]);
  } else {
    isNewUser = true;
    const coords = CITY_COORDINATES.Bengaluru;
    const displayName =
      sbUser.user_metadata?.full_name?.trim() ||
      sbUser.user_metadata?.name?.trim() ||
      email.split('@')[0];
    const inserted = await db.query<UserRow>(
      `INSERT INTO users (id, email, password_hash, name, address, city, lat, lng, diet, allergens, default_budget, is_eval_user)
       VALUES ($1, $2, $3, $4, $5, 'Bengaluru', $6, $7, 'veg', ARRAY[]::TEXT[], NULL, FALSE)
       RETURNING *`,
      [
        crypto.randomUUID(),
        email,
        hashPassword(crypto.randomBytes(24).toString('hex')),
        displayName,
        coords.defaultAddress,
        coords.lat,
        coords.lng,
      ]
    );
    user = mapUserRow(inserted.rows[0]);
  }

  const issued = await issueUserToken(db, user, 'google-oauth');
  let shouldSendWelcome = isNewUser;
  if (!isNewUser) {
    // Retry welcome email automatically if an earlier signup attempt failed (e.g., blocked SMTP)
    const existingMail = await db
      .query<{ status: string }>(
        `SELECT status FROM email_logs WHERE user_id = $1 AND template = 'welcome' LIMIT 1`,
        [user.id]
      )
      .catch(() => ({ rows: [] as Array<{ status: string }> }));
    if (existingMail.rows[0]?.status === 'failed') {
      shouldSendWelcome = true;
    }
  }

  if (shouldSendWelcome) {
    const mailPromise = sendWelcomeEmail(db, user, {
      signupMethod: 'google',
      sender: options?.emailSender,
    }).catch(() => null);
    if (options?.waitForEmail) {
      await mailPromise;
    } else {
      void mailPromise;
    }
  }
  return {
    user,
    token: issued.token,
    expires_at: issued.expires_at,
    is_new_user: isNewUser,
    welcome_email_queued: shouldSendWelcome,
  };
}

export async function logoutToken(db: DatabaseClient, jti: string): Promise<void> {
  await db.query(
    `UPDATE auth_tokens SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL`,
    [jti]
  );
}

export const EvalTokenSchema = z.object({
  diet: z.enum(ALLOWED_DIETS),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().positive().nullable().optional(),
  address: z.string().optional(),
  name: z.string().optional(),
});

export async function createEvalUserAndToken(
  db: DatabaseClient,
  rawInput: z.input<typeof EvalTokenSchema>
): Promise<{ token: string; user_id: string; expires_at: string; profile: UserProfile }> {
  const input = EvalTokenSchema.parse(rawInput);
  const userId = crypto.randomUUID();
  const city = normalizeCity(input.city);
  const coords = CITY_COORDINATES[city];
  const allergens = normalizeAllergens(input.allergens);
  const email = `eval-${userId.slice(0, 12)}@eval.twiggy.local`;
  const passwordHash = hashPassword(crypto.randomBytes(16).toString('hex'));

  const inserted = await db.query<UserRow>(
    `INSERT INTO users (id, email, password_hash, name, address, city, lat, lng, diet, allergens, default_budget, is_eval_user)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)
     RETURNING *`,
    [
      userId,
      email,
      passwordHash,
      input.name?.trim() || `Eval User (${city})`,
      input.address?.trim() || coords.defaultAddress,
      city,
      coords.lat,
      coords.lng,
      input.diet,
      allergens,
      input.budget != null ? Math.round(input.budget) : null,
    ]
  );

  const user = mapUserRow(inserted.rows[0]);
  const issued = await issueUserToken(db, user, 'eval-mcp');
  return {
    token: issued.token,
    user_id: user.id,
    expires_at: issued.expires_at,
    profile: user,
  };
}

export async function authenticateBearerToken(
  db: DatabaseClient,
  rawToken: string
): Promise<{ user: UserProfile; jti: string }> {
  const token = rawToken.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    throw new CommerceError(401, 'UNAUTHORIZED', 'Missing Bearer token.');
  }

  const payload = verifyJwt(token);

  const tokenRes = await db.query<{
    jti: string;
    user_id: string;
    expires_at: string | Date;
    revoked_at: string | Date | null;
  }>(`SELECT jti, user_id, expires_at, revoked_at FROM auth_tokens WHERE jti = $1`, [payload.jti]);

  if (tokenRes.rows.length === 0) {
    throw new CommerceError(401, 'INVALID_TOKEN', 'Token session not found.');
  }

  const tokenRow = tokenRes.rows[0];
  if (tokenRow.revoked_at !== null) {
    throw new CommerceError(401, 'TOKEN_REVOKED', 'Token has been revoked. Please log in again.');
  }
  if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
    throw new CommerceError(401, 'TOKEN_EXPIRED', 'Token has expired.');
  }

  const userRes = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [payload.sub]);
  if (userRes.rows.length === 0) {
    throw new CommerceError(401, 'USER_NOT_FOUND', 'Authenticated user no longer exists.');
  }

  return {
    user: mapUserRow(userRes.rows[0]),
    jti: payload.jti,
  };
}

export const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().min(3).max(250).optional(),
  city: z.string().optional(),
  diet: z.enum(ALLOWED_DIETS).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().nullable().optional(),
});

export async function updateUserProfile(
  db: DatabaseClient,
  userId: string,
  rawInput: z.input<typeof UpdateProfileSchema>
): Promise<UserProfile> {
  const input = UpdateProfileSchema.parse(rawInput);

  const existing = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
  if (existing.rows.length === 0) {
    throw new CommerceError(404, 'USER_NOT_FOUND', 'User not found.');
  }
  const current = mapUserRow(existing.rows[0]);

  const nextCity = input.city ? normalizeCity(input.city) : current.city;
  const cityChanged = nextCity !== current.city;
  const coords = CITY_COORDINATES[normalizeCity(nextCity)];

  const nextName = input.name?.trim() ?? current.name;
  const nextAddress = input.address?.trim() ?? (cityChanged ? coords.defaultAddress : current.address);
  const nextLat = cityChanged ? coords.lat : current.lat;
  const nextLng = cityChanged ? coords.lng : current.lng;
  const nextDiet = input.diet ? normalizeDiet(input.diet) : current.diet;
  const nextAllergens = input.allergens !== undefined ? normalizeAllergens(input.allergens) : current.allergens;
  const nextBudget =
    input.default_budget !== undefined ? input.default_budget : current.default_budget;

  const updated = await db.query<UserRow>(
    `UPDATE users
     SET name = $2,
         address = $3,
         city = $4,
         lat = $5,
         lng = $6,
         diet = $7,
         allergens = $8,
         default_budget = $9,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      userId,
      nextName,
      nextAddress,
      nextCity,
      nextLat,
      nextLng,
      nextDiet,
      nextAllergens,
      nextBudget,
    ]
  );

  return mapUserRow(updated.rows[0]);
}
