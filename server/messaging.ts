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

export const DEFAULT_PLATFORM_EMAIL = 'authflowai.platform@gmail.com';
export const DEFAULT_EMAIL_SENDER = `AuthFlow AI <${DEFAULT_PLATFORM_EMAIL}>`;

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

function getSmtpTransporter(config: ReturnType<typeof resolveSmtpConfig>): Transporter {
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass }
    });
    cachedTransporterKey = key;
  }
  return cachedTransporter;
}

export async function sendEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<void> {
  if (!isSmtpConfigured()) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }

  const config = resolveSmtpConfig();
  const transporter = getSmtpTransporter(config);

  await transporter.sendMail({
    from: config.from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html
  });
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
