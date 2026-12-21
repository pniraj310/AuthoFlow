import crypto from 'crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { OAuth2Client } from 'google-auth-library';

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  givenName: string;
  familyName: string;
  name: string;
  picture: string | null;
}

export function getGoogleClientId(): string | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  return id || null;
}

export function getGoogleClientSecret(): string | null {
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return secret || null;
}

export function getGoogleRedirectUri(fallbackOrigin?: string): string | null {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (configured) return configured;
  if (fallbackOrigin) {
    return `${fallbackOrigin.replace(/\/$/, '')}/api/auth/google/callback`;
  }
  return null;
}

export function isSmtpConfigured(): boolean {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  return Boolean(host && user && pass);
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashOtpCode(
  secret: string,
  challengeId: string,
  channel: string,
  identifier: string,
  code: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${challengeId}:${channel}:${identifier}:${code}`)
    .digest('hex');
}

export function verifyOtpHash(expectedHash: string, candidateHash: string): boolean {
  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(candidateHash, 'hex');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

let cachedTransporter: Transporter | null = null;
let cachedTransporterKey: string | null = null;
let verifiedTransporterKey: string | null = null;

export const DEFAULT_PLATFORM_EMAIL = 'authflowai.platform@gmail.com';
export const DEFAULT_EMAIL_SENDER = `AuthFlow AI <${DEFAULT_PLATFORM_EMAIL}>`;

export interface EmailDeliveryInfo {
  messageId: string;
  accepted: string[];
  rejected: string[];
  response?: string;
}

export function maskEmail(raw: string): string {
  const value = String(raw || '').trim().toLowerCase();
  const atIdx = value.indexOf('@');
  if (atIdx <= 0) return '[invalid-email]';
  const local = value.slice(0, atIdx);
  const domain = value.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}

function resolveSmtpConfig() {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER!.trim();
  const rawPass = process.env.SMTP_PASS!.trim();
  // Gmail displays 16-character App Passwords in space-separated groups of four
  const pass = host.toLowerCase() === 'smtp.gmail.com' ? rawPass.replace(/\s+/g, '') : rawPass;
  const rawFrom = process.env.SMTP_FROM?.trim();
  const from = rawFrom
    ? rawFrom.includes('<')
      ? rawFrom
      : `AuthFlow AI <${rawFrom}>`
    : `AuthFlow AI <${user || DEFAULT_PLATFORM_EMAIL}>`;
  return { host, port, secure, user, pass, from };
}

function extractSafeSmtpError(err: unknown): {
  code?: string;
  responseCode?: number;
  command?: string;
  message: string;
} {
  const e = err as Record<string, any> | null;
  return {
    code: typeof e?.code === 'string' ? e.code : undefined,
    responseCode: typeof e?.responseCode === 'number' ? e.responseCode : undefined,
    command: typeof e?.command === 'string' ? e.command : undefined,
    message: typeof e?.message === 'string' ? e.message : 'SMTP_SEND_FAILED'
  };
}

function getSmtpTransporter(config: ReturnType<typeof resolveSmtpConfig>): {
  transporter: Transporter;
  key: string;
} {
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: { user: config.user, pass: config.pass }
    });
    cachedTransporterKey = key;
    verifiedTransporterKey = null;
  }
  return { transporter: cachedTransporter, key };
}

export async function verifySmtpConnection(): Promise<{
  connected: boolean;
  code?: string;
  responseCode?: number;
  command?: string;
  error?: string;
}> {
  if (!isSmtpConfigured()) {
    console.warn('[AuthFlow SMTP] Connection status: NOT_CONFIGURED (missing SMTP_HOST/SMTP_USER/SMTP_PASS)');
    return { connected: false, code: 'SMTP_NOT_CONFIGURED', error: 'SMTP_NOT_CONFIGURED' };
  }
  const config = resolveSmtpConfig();
  const { transporter, key } = getSmtpTransporter(config);
  if (verifiedTransporterKey === key) {
    return { connected: true };
  }
  try {
    await transporter.verify();
    verifiedTransporterKey = key;
    console.info('[AuthFlow SMTP] Connection status: VERIFIED', {
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      from: config.from
    });
    return { connected: true };
  } catch (err) {
    verifiedTransporterKey = null;
    cachedTransporter = null;
    cachedTransporterKey = null;
    const safeErr = extractSafeSmtpError(err);
    console.error('[AuthFlow SMTP] Connection status: FAILED', {
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      message: safeErr.message
    });
    return {
      connected: false,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      error: safeErr.message
    };
  }
}

export async function sendEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailDeliveryInfo> {
  if (!isSmtpConfigured()) {
    throw Object.assign(new Error('SMTP_NOT_CONFIGURED'), { code: 'SMTP_NOT_CONFIGURED' });
  }

  const config = resolveSmtpConfig();
  const verification = await verifySmtpConnection();
  if (!verification.connected) {
    throw Object.assign(new Error(verification.error || 'SMTP_CONNECTION_FAILED'), {
      code: verification.code || 'SMTP_CONNECTION_FAILED',
      responseCode: verification.responseCode,
      command: verification.command
    });
  }

  const { transporter } = getSmtpTransporter(config);

  try {
    const info = await transporter.sendMail({
      from: config.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    const accepted = Array.isArray(info.accepted) ? info.accepted.map(String) : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected.map(String) : [];

    if (accepted.length === 0 || rejected.length > 0) {
      const rejectErr = Object.assign(
        new Error(`SMTP server rejected recipient (${rejected.length} rejected, ${accepted.length} accepted)`),
        { code: 'SMTP_RECIPIENT_REJECTED', rejected }
      );
      throw rejectErr;
    }

    console.info('[AuthFlow SMTP] Email accepted by SMTP server', {
      to: maskEmail(params.to),
      from: config.from,
      messageId: info.messageId,
      acceptedCount: accepted.length
    });

    return {
      messageId: info.messageId || '',
      accepted,
      rejected,
      response: typeof info.response === 'string' ? info.response : undefined
    };
  } catch (err) {
    // Reset cached transporter on connection/auth failures so next call re-establishes cleanly
    const safeErr = extractSafeSmtpError(err);
    if (safeErr.code && ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EAUTH', 'EPIPE'].includes(safeErr.code)) {
      verifiedTransporterKey = null;
      cachedTransporter = null;
      cachedTransporterKey = null;
    }
    console.error('[AuthFlow SMTP] Email delivery failed', {
      to: maskEmail(params.to),
      host: config.host,
      port: config.port,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      message: safeErr.message
    });
    throw err;
  }
}

export function normalizePhoneE164(rawPhone: string, countryCode = '+91'): string | null {
  if (!rawPhone || typeof rawPhone !== 'string') return null;
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  const compact = trimmed.replace(/[\s().-]/g, '');

  let normalized = '';
  if (compact.startsWith('+')) {
    normalized = compact;
  } else if (compact.startsWith('00')) {
    normalized = `+${compact.slice(2)}`;
  } else {
    const cleanCc = (countryCode || '+91').trim().replace(/[^\d+]/g, '');
    const prefix = cleanCc.startsWith('+') ? cleanCc : `+${cleanCc}`;
    const national = compact.replace(/^0+/, '');
    normalized = `${prefix}${national}`;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

let cachedOAuthClient: OAuth2Client | null = null;
let cachedOAuthClientId: string | null = null;

function getGoogleOAuthClient(clientId: string): OAuth2Client {
  if (!cachedOAuthClient || cachedOAuthClientId !== clientId) {
    cachedOAuthClient = new OAuth2Client(clientId);
    cachedOAuthClientId = clientId;
  }
  return cachedOAuthClient;
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('GOOGLE_OAUTH_NOT_CONFIGURED');
  }

  const client = getGoogleOAuthClient(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId
  });

  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error('INVALID_GOOGLE_TOKEN');
  }

  const validIssuers = new Set(['https://accounts.google.com', 'accounts.google.com']);
  if (!payload.iss || !validIssuers.has(payload.iss)) {
    throw new Error('INVALID_GOOGLE_ISSUER');
  }

  if (payload.aud !== clientId) {
    throw new Error('INVALID_GOOGLE_AUDIENCE');
  }

  if (!payload.exp || payload.exp * 1000 <= Date.now()) {
    throw new Error('EXPIRED_GOOGLE_TOKEN');
  }

  if (!payload.email || payload.email_verified !== true) {
    throw new Error('GOOGLE_EMAIL_NOT_VERIFIED');
  }

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    givenName: payload.given_name?.trim() || payload.name?.split(/\s+/)[0] || 'Patient',
    familyName: payload.family_name?.trim() || payload.name?.split(/\s+/).slice(1).join(' ') || 'User',
    name: payload.name?.trim() || payload.email,
    picture: payload.picture?.trim() || null
  };
}

export function createGoogleAuthorizationUrl(state: string, fallbackOrigin?: string): string {
  const clientId = getGoogleClientId();
  const clientSecret = getGoogleClientSecret();
  const redirectUri = getGoogleRedirectUri(fallbackOrigin);
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('GOOGLE_OAUTH_CODE_FLOW_NOT_CONFIGURED');
  }

  const oauthClient = new OAuth2Client(clientId, clientSecret, redirectUri);
  return oauthClient.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    prompt: 'select_account'
  });
}

export async function exchangeGoogleCodeAndVerify(code: string, fallbackOrigin?: string): Promise<VerifiedGoogleIdentity> {
  const clientId = getGoogleClientId();
  const clientSecret = getGoogleClientSecret();
  const redirectUri = getGoogleRedirectUri(fallbackOrigin);
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('GOOGLE_OAUTH_CODE_FLOW_NOT_CONFIGURED');
  }

  const oauthClient = new OAuth2Client(clientId, clientSecret, redirectUri);
  const { tokens } = await oauthClient.getToken(code);
  if (!tokens.id_token) {
    throw new Error('INVALID_GOOGLE_TOKEN');
  }
  return verifyGoogleIdToken(tokens.id_token);
}
