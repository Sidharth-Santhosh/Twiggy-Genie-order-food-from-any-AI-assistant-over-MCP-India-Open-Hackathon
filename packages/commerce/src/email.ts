import crypto from 'node:crypto';
import type { DatabaseClient } from '@twiggy/database';
import type { OrderView, UserProfile } from '@twiggy/shared';
import nodemailer from 'nodemailer';

export interface EmailLogRecord {
  id: string;
  user_id: string;
  recipient_email: string;
  template: string;
  subject: string;
  provider: string;
  status: 'sent' | 'logged' | 'failed';
  provider_message_id: string | null;
  error_message: string | null;
  created_at: string;
}

export interface SmtpSendPayload {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailSender = (payload: SmtpSendPayload) => Promise<{ messageId?: string | null }>;

export interface SendWelcomeEmailOptions {
  signupMethod?: 'email' | 'google';
  appUrl?: string;
  sender?: EmailSender;
  fetcher?: typeof fetch;
}

const ensuredDbs = new WeakSet<object>();

async function ensureEmailLogsTable(db: DatabaseClient): Promise<void> {
  if (ensuredDbs.has(db)) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL,
      template TEXT NOT NULL,
      subject TEXT NOT NULL,
      provider TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sent', 'logged', 'failed')),
      provider_message_id TEXT NULL,
      error_message TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, template)
    )
  `);
  await db.query(`ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY`).catch(() => {});
  ensuredDbs.add(db);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveAppUrl(override?: string): string {
  const fromEnv =
    override?.trim() ||
    process.env.APP_URL?.trim() ||
    process.env.CORS_ORIGIN?.split(',')[0]?.trim() ||
    'https://twiggy-genie-lemon-three.vercel.app';
  return fromEnv.replace(/\/$/, '');
}

const DIET_DISPLAY: Record<UserProfile['diet'], string> = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-Vegetarian',
};

export function buildWelcomeEmail(
  user: UserProfile,
  options?: { signupMethod?: 'email' | 'google'; appUrl?: string }
): { subject: string; html: string; text: string } {
  const appUrl = resolveAppUrl(options?.appUrl);
  const workspaceUrl = `${appUrl}/workspace`;
  const restaurantsUrl = `${appUrl}/restaurants`;
  const profileUrl = `${appUrl}/profile`;

  const firstName = user.name.trim().split(/\s+/)[0] || 'there';
  const safeAppUrl = escapeHtml(appUrl);
  const safeName = escapeHtml(user.name);
  const safeFirst = escapeHtml(firstName);
  const safeCity = escapeHtml(user.city);
  const safeAddress = escapeHtml(user.address);
  const safeDiet = escapeHtml(DIET_DISPLAY[user.diet] ?? user.diet);
  const allergenLabel =
    user.allergens.length > 0 ? user.allergens.join(', ') : 'None declared (always verify dishes)';
  const safeAllergens = escapeHtml(allergenLabel);
  const budgetLabel =
    user.default_budget !== null ? `₹${user.default_budget} default cap` : 'Flexible (no fixed cap)';
  const safeBudget = escapeHtml(budgetLabel);
  const signupNote =
    options?.signupMethod === 'google'
      ? 'Your account was activated instantly using Google Sign-In.'
      : 'Your account is active and ready for safe AI food ordering.';

  const subject = `Welcome to Twiggy Genie, ${firstName}! Your Safe Food Concierge is Ready`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#F2F7F3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#152218;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DDE8E0;border-radius:20px;overflow:hidden;">
    <tr>
      <td style="background:linear-gradient(135deg,#1B5E34,#1E6F3D);padding:28px 32px;color:#FFFFFF;">
        <table role="presentation" cellspacing="0" cellpadding="0" style="margin-bottom:12px;">
          <tr>
            <td style="vertical-align:middle;padding-right:10px;">
              <img src="${safeAppUrl}/logo.png?v=4" alt="Twiggy Genie" width="64" height="38" style="display:block;border-radius:9px;border:1px solid rgba(255,255,255,0.25);" />
            </td>
            <td style="vertical-align:middle;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#BCE5C9;">
              TWIGGY GENIE • AI FOOD COMMERCE OVER MCP
            </td>
          </tr>
        </table>
        <h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:800;color:#FFFFFF;">
          Welcome aboard, ${safeFirst}!
        </h1>
        <p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#E2F4E8;">
          One conversation. Every craving, safely delivered.
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:28px 32px;">
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#243529;">
          Hi ${safeName},<br /><br />
          ${escapeHtml(signupNote)} Every restaurant search, ingredient check, rupee budget calculation, and checkout step is enforced deterministically on our server for your safety.
        </p>

        <div style="background:#F2F7F3;border:1px solid #D4E4D8;border-radius:14px;padding:18px 20px;margin:20px 0;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1E6F3D;margin-bottom:10px;">
            Your Active Safety & Delivery Profile
          </div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="4" style="font-size:13px;color:#152218;">
            <tr>
              <td style="color:#55685B;width:130px;vertical-align:top;"><strong>Delivery City:</strong></td>
              <td>${safeCity}</td>
            </tr>
            <tr>
              <td style="color:#55685B;vertical-align:top;"><strong>Saved Address:</strong></td>
              <td>${safeAddress}</td>
            </tr>
            <tr>
              <td style="color:#55685B;vertical-align:top;"><strong>Dietary Guard:</strong></td>
              <td>${safeDiet}</td>
            </tr>
            <tr>
              <td style="color:#55685B;vertical-align:top;"><strong>Allergy Filter:</strong></td>
              <td>${safeAllergens}</td>
            </tr>
            <tr>
              <td style="color:#55685B;vertical-align:top;"><strong>Budget Cap:</strong></td>
              <td>${safeBudget}</td>
            </tr>
          </table>
        </div>

        <h2 style="margin:22px 0 10px;font-size:15px;color:#152218;">Quick ways to start ordering:</h2>
        <ul style="margin:0 0 22px;padding-left:20px;font-size:14px;line-height:1.65;color:#243529;">
          <li><strong>Browse Website:</strong> Explore kitchens, AI chat, and live tracking anytime at <a href="${safeAppUrl}" style="color:#1E6F3D;font-weight:600;text-decoration:none;">${safeAppUrl}</a>.</li>
          <li><strong>Order Concierge:</strong> Describe what you feel like eating (for example, <em>"Spicy veg dinner under ₹300 that arrives in 30 mins"</em>).</li>
          <li><strong>Curated Kitchens:</strong> Browse <strong>120 restaurants</strong> and <strong>3,000 dishes</strong> across 6 Indian cities at <a href="${restaurantsUrl}" style="color:#1E6F3D;font-weight:600;text-decoration:none;">Restaurants</a>.</li>
          <li><strong>Trust-First Checkout:</strong> No order is ever placed automatically—you always review itemized prices, GST, and ETAs before confirming.</li>
          <li><strong>Connect Any MCP Client:</strong> Use your personal bearer token from <a href="${profileUrl}" style="color:#1E6F3D;font-weight:600;text-decoration:none;">Profile & Settings</a> to order from Claude Desktop, Cursor, or MCP Inspector.</li>
        </ul>

        <div style="text-align:center;margin:26px 0 20px;">
          <a href="${workspaceUrl}" style="display:inline-block;background:#1E6F3D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 26px;border-radius:999px;margin:4px 6px;">
            Open Order Concierge &rarr;
          </a>
          <a href="${safeAppUrl}" style="display:inline-block;background:#E7F3EA;color:#1E6F3D;border:1px solid #C8E1CF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:999px;margin:4px 6px;">
            Browse Twiggy Genie
          </a>
        </div>

        <p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #E6EFE9;font-size:12px;line-height:1.5;color:#55685B;">
          <strong>Website:</strong> <a href="${safeAppUrl}" style="color:#1E6F3D;">${safeAppUrl}</a><br />
          <strong>Safety Note:</strong> Shared-kitchen cross-contamination cannot be ruled out unless certified by the restaurant. Update your diet, allergies, or delivery address anytime on your <a href="${profileUrl}" style="color:#1E6F3D;">Profile page</a>.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Welcome to Twiggy Genie, ${firstName}!`,
    `One conversation. Every craving, safely delivered.`,
    '',
    signupNote,
    '',
    'Your Active Safety & Delivery Profile:',
    `- Delivery City: ${user.city}`,
    `- Saved Address: ${user.address}`,
    `- Dietary Guard: ${DIET_DISPLAY[user.diet] ?? user.diet}`,
    `- Allergy Filter: ${allergenLabel}`,
    `- Budget Cap: ${budgetLabel}`,
    '',
    'Get Started:',
    `- Visit Website: ${appUrl}`,
    `- Order Concierge: ${workspaceUrl}`,
    `- Browse 120 Kitchens: ${restaurantsUrl}`,
    `- Manage Profile & MCP Token: ${profileUrl}`,
    '',
    'Safety Note: Shared-kitchen cross-contamination cannot be ruled out unless certified by the restaurant.',
  ].join('\n');

  return { subject, html, text };
}

function parseFromAddress(rawFrom: string | undefined, fallbackEmail?: string): {
  formatted: string;
  email: string;
  name: string;
} {
  const cleaned = rawFrom?.trim().replace(/^["']|["']$/g, '');
  if (cleaned) {
    const match = cleaned.match(/^(.*?)\s*<([^<>]+)>$/);
    if (match) {
      return {
        formatted: cleaned,
        name: match[1].trim() || 'Twiggy Genie',
        email: match[2].trim(),
      };
    }
    if (cleaned.includes('@')) {
      return { formatted: `Twiggy Genie <${cleaned}>`, name: 'Twiggy Genie', email: cleaned };
    }
  }
  const email = fallbackEmail || 'no-reply@twiggy.local';
  return {
    formatted: fallbackEmail ? `Twiggy Genie <${fallbackEmail}>` : 'Twiggy Genie <no-reply@twiggy.local>',
    name: 'Twiggy Genie',
    email,
  };
}

async function sendViaGmailWebhook(params: {
  webhookUrl: string;
  secret?: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  fetcher: typeof fetch;
}): Promise<{ provider: string; status: 'sent'; messageId: string | null }> {
  const res = await params.fetcher(params.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      secret: params.secret || undefined,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Gmail webhook error (${res.status}): ${rawText.slice(0, 240)}`);
  }
  try {
    const parsed = JSON.parse(rawText) as { ok?: boolean; error?: string; messageId?: string };
    if (parsed.ok === false) {
      throw new Error(`Gmail webhook error: ${parsed.error || rawText.slice(0, 200)}`);
    }
    return {
      provider: 'gmail-https',
      status: 'sent',
      messageId: parsed.messageId ?? null,
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Gmail webhook error')) {
      throw err;
    }
    throw new Error(
      `Gmail webhook returned unexpected non-JSON response: ${rawText.slice(0, 160)}`
    );
  }
}

async function sendViaBrevoApi(params: {
  apiKey: string;
  senderName: string;
  senderEmail: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  fetcher: typeof fetch;
}): Promise<{ provider: string; status: 'sent'; messageId: string | null }> {
  const res = await params.fetcher('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': params.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: params.senderName, email: params.senderEmail },
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Brevo API error (${res.status}): ${rawText.slice(0, 240)}`);
  }
  const parsed = rawText ? (JSON.parse(rawText) as { messageId?: string }) : {};
  return {
    provider: 'brevo',
    status: 'sent',
    messageId: parsed.messageId ?? null,
  };
}

async function sendViaResendApi(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  fetcher: typeof fetch;
}): Promise<{ provider: string; status: 'sent'; messageId: string | null }> {
  const res = await params.fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Resend API error (${res.status}): ${rawText.slice(0, 240)}`);
  }
  const parsed = rawText ? (JSON.parse(rawText) as { id?: string }) : {};
  return {
    provider: 'resend',
    status: 'sent',
    messageId: parsed.id ?? null,
  };
}

async function deliverViaConfiguredProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  sender?: EmailSender;
  fetcher?: typeof fetch;
}): Promise<{ provider: string; status: 'sent' | 'logged'; messageId: string | null }> {
  const fetcher = params.fetcher ?? fetch;
  const gmailUser = (process.env.GMAIL_USER || process.env.SMTP_USER)?.trim();
  const rawPass = (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS)?.trim();
  const gmailPass = rawPass ? rawPass.replace(/\s+/g, '') : '';
  const from = parseFromAddress(process.env.MAIL_FROM, gmailUser);

  if (params.sender) {
    const result = await params.sender({
      from: from.formatted,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return {
      provider: 'gmail-smtp',
      status: 'sent',
      messageId: result?.messageId ?? null,
    };
  }

  const gmailWebhookUrl = process.env.GMAIL_WEBHOOK_URL?.trim();
  const brevoApiKey = process.env.BREVO_API_KEY?.trim();
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const errors: Array<{ provider: string; message: string }> = [];

  // HTTPS (port 443) providers first — Render free web services block outbound SMTP ports 25/465/587.
  if (gmailWebhookUrl) {
    try {
      return await sendViaGmailWebhook({
        webhookUrl: gmailWebhookUrl,
        secret: process.env.GMAIL_WEBHOOK_SECRET?.trim(),
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
        fetcher,
      });
    } catch (err) {
      errors.push({
        provider: 'gmail-https',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (brevoApiKey && (gmailUser || process.env.MAIL_FROM)) {
    try {
      return await sendViaBrevoApi({
        apiKey: brevoApiKey,
        senderName: from.name,
        senderEmail: from.email,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
        fetcher,
      });
    } catch (err) {
      errors.push({
        provider: 'brevo',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (resendApiKey) {
    try {
      return await sendViaResendApi({
        apiKey: resendApiKey,
        from: process.env.MAIL_FROM?.trim() || 'Twiggy Genie <onboarding@resend.dev>',
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
        fetcher,
      });
    } catch (err) {
      errors.push({
        provider: 'resend',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (gmailUser && gmailPass) {
    try {
      const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
      const smtpPortRaw = Number(process.env.SMTP_PORT || '465');
      const smtpPort = Number.isFinite(smtpPortRaw) && smtpPortRaw > 0 ? smtpPortRaw : 465;
      const smtpSecure =
        process.env.SMTP_SECURE !== undefined
          ? process.env.SMTP_SECURE.trim().toLowerCase() === 'true'
          : smtpPort === 465;

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      const info = await transporter.sendMail({
        from: from.formatted,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });

      return {
        provider: 'gmail-smtp',
        status: 'sent',
        messageId: info.messageId ?? null,
      };
    } catch (err) {
      errors.push({
        provider: 'gmail-smtp',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (errors.length > 0) {
    const primary = errors[0];
    const wrapped = new Error(primary.message) as Error & { providerName?: string };
    wrapped.providerName = primary.provider;
    throw wrapped;
  }

  // Zero-config local / test outbox fallback (never breaks signup/order without email env vars)
  if (process.env.NODE_ENV !== 'test') {
    console.log(`[TwiggyMail:log] Email queued for ${params.to} — "${params.subject}"`);
  }
  return { provider: 'log', status: 'logged', messageId: null };
}

async function dispatchAndLogEmail(params: {
  db: DatabaseClient;
  user: UserProfile;
  template: string;
  subject: string;
  html: string;
  text: string;
  options?: Pick<SendWelcomeEmailOptions, 'sender' | 'fetcher'>;
}): Promise<EmailLogRecord | null> {
  const { db, user, template, subject, html, text, options } = params;
  if (user.is_eval_user || user.email.endsWith('@eval.twiggy.local')) {
    return null;
  }

  await ensureEmailLogsTable(db);

  const existing = await db.query<EmailLogRecord>(
    `SELECT * FROM email_logs WHERE user_id = $1 AND template = $2 LIMIT 1`,
    [user.id, template]
  );
  if (existing.rows.length > 0 && existing.rows[0].status !== 'failed') {
    return existing.rows[0];
  }

  const logId = existing.rows[0]?.id ?? crypto.randomUUID();
  let provider = 'log';
  let status: 'sent' | 'logged' | 'failed' = 'logged';
  let messageId: string | null = null;
  let errorMessage: string | null = null;

  try {
    const delivered = await deliverViaConfiguredProvider({
      to: user.email,
      subject,
      html,
      text,
      sender: options?.sender,
      fetcher: options?.fetcher,
    });
    provider = delivered.provider;
    status = delivered.status;
    messageId = delivered.messageId;
  } catch (err) {
    status = 'failed';
    provider = (err as { providerName?: string })?.providerName || 'gmail-smtp';
    errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[TwiggyMail:error] ${template} email failed for ${user.email}: ${errorMessage}`);
  }

  const saved = await db.query<EmailLogRecord>(
    `INSERT INTO email_logs (id, user_id, recipient_email, template, subject, provider, status, provider_message_id, error_message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (user_id, template) DO UPDATE
       SET provider = EXCLUDED.provider,
           status = EXCLUDED.status,
           provider_message_id = EXCLUDED.provider_message_id,
           error_message = EXCLUDED.error_message,
           created_at = NOW()
     RETURNING *`,
    [logId, user.id, user.email, template, subject, provider, status, messageId, errorMessage]
  );

  return saved.rows[0];
}

export async function sendWelcomeEmail(
  db: DatabaseClient,
  user: UserProfile,
  options?: SendWelcomeEmailOptions
): Promise<EmailLogRecord | null> {
  const { subject, html, text } = buildWelcomeEmail(user, {
    signupMethod: options?.signupMethod,
    appUrl: options?.appUrl,
  });
  return dispatchAndLogEmail({
    db,
    user,
    template: 'welcome',
    subject,
    html,
    text,
    options,
  });
}

export function buildOrderReceiptEmail(
  user: UserProfile,
  order: OrderView,
  options?: { appUrl?: string }
): { subject: string; html: string; text: string } {
  const appUrl = resolveAppUrl(options?.appUrl);
  const trackUrl = `${appUrl}/orders`;
  const workspaceUrl = `${appUrl}/workspace`;

  const firstName = user.name.trim().split(/\s+/)[0] || 'there';
  const safeAppUrl = escapeHtml(appUrl);
  const safeTrackUrl = escapeHtml(trackUrl);
  const safeName = escapeHtml(user.name);
  const safeOrderId = escapeHtml(order.id);
  const safeRestaurant = escapeHtml(order.restaurant_name);
  const safeCity = escapeHtml(order.restaurant_city);
  const safeAddress = escapeHtml(order.delivery_address);
  const etaSummary = `~${order.eta.eta_minutes} mins (${order.eta.prep_minutes}m prep + ${order.eta.travel_minutes}m travel)`;
  const deliveryFeeLabel =
    order.pricing.delivery_fee === 0 ? 'FREE' : `₹${order.pricing.delivery_fee}`;

  const subject = `Order Confirmed (${order.id}) — ${order.restaurant_name} | Twiggy Genie`;

  const itemRowsHtml = order.items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #E6EFE9;color:#152218;">
            <strong>${item.quantity}&times;</strong> ${escapeHtml(item.name)}
          </td>
          <td style="padding:8px 0;border-bottom:1px solid #E6EFE9;text-align:right;color:#152218;font-family:monospace;">
            ₹${item.line_total}
          </td>
        </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#F2F7F3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#152218;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #DDE8E0;border-radius:20px;overflow:hidden;">
    <tr>
      <td style="background:linear-gradient(135deg,#1B5E34,#1E6F3D);padding:26px 32px;color:#FFFFFF;">
        <table role="presentation" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
          <tr>
            <td style="vertical-align:middle;padding-right:10px;">
              <img src="${safeAppUrl}/logo.png?v=4" alt="Twiggy Genie" width="60" height="36" style="display:block;border-radius:9px;border:1px solid rgba(255,255,255,0.25);" />
            </td>
            <td style="vertical-align:middle;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#BCE5C9;">
              ORDER RECEIPT &bull; ${safeOrderId}
            </td>
          </tr>
        </table>
        <h1 style="margin:0;font-size:22px;line-height:1.25;font-weight:800;color:#FFFFFF;">
          Order Confirmed, ${escapeHtml(firstName)}!
        </h1>
        <p style="margin:6px 0 0;font-size:14px;color:#E2F4E8;">
          ${safeRestaurant} (${safeCity}) &bull; ETA ${escapeHtml(etaSummary)}
        </p>
      </td>
    </tr>

    <tr>
      <td style="padding:26px 32px;">
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#243529;">
          Hi ${safeName}, your order <strong>${safeOrderId}</strong> has been confirmed with deterministic dietary and allergen checks enforced.
        </p>

        <div style="background:#F2F7F3;border:1px solid #D4E4D8;border-radius:14px;padding:16px 18px;margin-bottom:18px;font-size:13px;">
          <div><strong>Delivering to:</strong> ${safeAddress}</div>
          <div style="margin-top:4px;"><strong>Estimated Arrival:</strong> ${escapeHtml(etaSummary)}</div>
        </div>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
          ${itemRowsHtml}
          <tr>
            <td style="padding:10px 0 4px;color:#55685B;">Item Subtotal</td>
            <td style="padding:10px 0 4px;text-align:right;font-family:monospace;">₹${order.pricing.subtotal}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#55685B;">Delivery Fee</td>
            <td style="padding:4px 0;text-align:right;font-family:monospace;">${escapeHtml(deliveryFeeLabel)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0 10px;border-bottom:1px solid #D4E4D8;color:#55685B;">Taxes (5% GST)</td>
            <td style="padding:4px 0 10px;border-bottom:1px solid #D4E4D8;text-align:right;font-family:monospace;">₹${order.pricing.taxes}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 0;font-size:15px;font-weight:800;color:#152218;">Total</td>
            <td style="padding:12px 0 0;text-align:right;font-size:16px;font-weight:800;color:#1E6F3D;font-family:monospace;">₹${order.pricing.total}</td>
          </tr>
        </table>

        <div style="text-align:center;margin:24px 0 16px;">
          <a href="${safeTrackUrl}" style="display:inline-block;background:#1E6F3D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:13px 26px;border-radius:999px;margin:4px 6px;">
            Track Live Order &rarr;
          </a>
          <a href="${escapeHtml(workspaceUrl)}" style="display:inline-block;background:#E7F3EA;color:#1E6F3D;border:1px solid #C8E1CF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px;margin:4px 6px;">
            Open Concierge
          </a>
        </div>

        <p style="margin:18px 0 0;padding-top:14px;border-top:1px solid #E6EFE9;font-size:12px;line-height:1.5;color:#55685B;">
          <strong>Live Tracker:</strong> <a href="${safeTrackUrl}" style="color:#1E6F3D;">${safeTrackUrl}</a><br />
          Shared-kitchen cross-contamination cannot be ruled out unless certified by the restaurant.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Order Confirmed (${order.id}) — ${order.restaurant_name} (${order.restaurant_city})`,
    `Delivering to: ${order.delivery_address}`,
    `Estimated Arrival: ${etaSummary}`,
    '',
    'Items:',
    ...order.items.map((i) => `- ${i.quantity}x ${i.name}: ₹${i.line_total}`),
    '',
    `Subtotal: ₹${order.pricing.subtotal}`,
    `Delivery Fee: ${deliveryFeeLabel}`,
    `Taxes (5% GST): ₹${order.pricing.taxes}`,
    `Total: ₹${order.pricing.total}`,
    '',
    `Track Live Order: ${trackUrl}`,
    `Open Concierge: ${workspaceUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export async function sendOrderReceiptEmail(
  db: DatabaseClient,
  user: UserProfile,
  order: OrderView,
  options?: Pick<SendWelcomeEmailOptions, 'appUrl' | 'sender' | 'fetcher'>
): Promise<EmailLogRecord | null> {
  const { subject, html, text } = buildOrderReceiptEmail(user, order, {
    appUrl: options?.appUrl,
  });
  return dispatchAndLogEmail({
    db,
    user,
    template: `order_receipt:${order.id}`,
    subject,
    html,
    text,
    options,
  });
}

export async function listUserEmailLogs(
  db: DatabaseClient,
  userId: string
): Promise<EmailLogRecord[]> {
  await ensureEmailLogsTable(db);
  const res = await db.query<EmailLogRecord>(
    `SELECT * FROM email_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );
  return res.rows;
}
