import { isSmtpConfigured, sendEmailMessage } from './messaging.ts';

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapEmailLayout(params: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const safePreheader = escapeHtml(params.preheader);
  const safeHeading = escapeHtml(params.heading);
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<p style="margin:24px 0 8px 0;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:11px 20px;background-color:#0f766e;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;border-radius:8px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </p>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f766e;padding:20px 28px;">
              <span style="font-size:16px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">AuthFlow AI</span>
              <span style="font-size:11px;color:#ccfbf1;margin-left:8px;font-weight:500;">Prior Authorization Platform</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px 0;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${safeHeading}
              </h1>
              <div style="font-size:14px;line-height:1.6;color:#334155;">
                ${params.bodyHtml}
              </div>
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.5;color:#64748b;">
              Sent by AuthFlow AI (authflowai.platform@gmail.com). This is an automated transactional message &mdash; please do not reply directly with sensitive medical details.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpEmailTemplate(params: { code: string; recipientName?: string }) {
  const name = params.recipientName?.trim() || 'there';
  const safeCode = escapeHtml(params.code);
  const safeName = escapeHtml(name);
  return {
    subject: 'Your AuthFlow AI sign-in verification code',
    text: `Hello ${name},\n\nYour AuthFlow AI 6-digit verification code is: ${params.code}\n\nThis code expires in 5 minutes and can only be used once. Never share this code with anyone.\n\nIf you did not request this code, you can safely ignore this email.`,
    html: wrapEmailLayout({
      preheader: 'Your single-use 6-digit AuthFlow AI sign-in code expires in 5 minutes.',
      heading: 'Your Sign-In Verification Code',
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">Use the single-use code below to finish signing in to your AuthFlow AI account:</p>
        <div style="margin:0 0 18px 0;padding:16px 20px;background-color:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;text-align:center;">
          <span style="font-size:28px;font-weight:700;letter-spacing:0.28em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#0f766e;">${safeCode}</span>
        </div>
        <p style="margin:0;font-size:13px;color:#475569;">This code expires in <strong>5 minutes</strong> and allows up to 5 attempts. Never share it with anyone.</p>
      `
    })
  };
}

export function buildWelcomeEmailTemplate(params: {
  name: string;
  role: string;
  appBaseUrl: string;
  supportEmail?: string;
}) {
  const safeName = escapeHtml(params.name);
  const roleLabel = params.role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const safeRole = escapeHtml(roleLabel);
  const supportEmail = (params.supportEmail || process.env.SMTP_USER || 'authflowai.platform@gmail.com').trim();
  const safeSupport = escapeHtml(supportEmail);
  const baseUrl = params.appBaseUrl.replace(/\/$/, '');
  return {
    subject: `Welcome to AuthFlow AI, ${params.name}!`,
    text:
      `Welcome to AuthFlow AI, ${params.name}!\n\n` +
      `Your AuthFlow AI account has been successfully created.\n` +
      `Assigned role: ${roleLabel}\n\n` +
      `AuthFlow AI helps care teams, hospitals, reviewers, and patients manage prior authorization requests, track approvals, upload secure documents, and receive timely updates.\n\n` +
      `Next steps:\n` +
      `1. Sign in at ${baseUrl}/login (using your password, Google Sign-In, or Email OTP).\n` +
      `2. Complete your profile at ${baseUrl}/profile.\n\n` +
      `Need help? Contact support at ${supportEmail}.`,
    html: wrapEmailLayout({
      preheader: 'Welcome to AuthFlow AI — your account has been created.',
      heading: `Welcome to AuthFlow AI, ${params.name}!`,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">Your <strong>AuthFlow AI</strong> account has been successfully created and is ready to use.</p>
        <div style="margin:0 0 16px 0;padding:12px 16px;background-color:#f0fdfa;border-left:4px solid #0f766e;border-radius:6px;font-size:13px;color:#0f172a;">
          <strong>Assigned Role:</strong> ${safeRole}
        </div>
        <p style="margin:0 0 12px 0;">AuthFlow AI streamlines healthcare prior authorizations by connecting patients, clinicians, hospitals, and reviewers in one secure platform for requests, documents, and real-time updates.</p>
        <p style="margin:0 0 8px 0;font-weight:600;color:#0f172a;">Getting started:</p>
        <ol style="margin:0 0 16px 18px;padding:0;font-size:13px;color:#334155;">
          <li style="margin-bottom:4px;">Sign in using your password, Google Sign-In, or single-use Email OTP.</li>
          <li>Complete your personal and role-specific details in your <strong>Profile</strong> page.</li>
        </ol>
        <p style="margin:0;font-size:12px;color:#64748b;">Need support? Reach our team at <a href="mailto:${safeSupport}" style="color:#0f766e;text-decoration:none;font-weight:600;">${safeSupport}</a>.</p>
      `,
      ctaLabel: 'Sign In & Complete Profile',
      ctaUrl: `${baseUrl}/profile`
    })
  };
}

export function buildAdditionalDocumentRequestEmailTemplate(params: {
  recipientName: string;
  paNumber: string;
  documentName: string;
  reason: string;
  instructions?: string | null;
  dueDate?: string | null;
  requestedByName?: string | null;
  appBaseUrl: string;
}) {
  const name = params.recipientName.trim() || 'User';
  const safeName = escapeHtml(name);
  const safePa = escapeHtml(params.paNumber);
  const safeDoc = escapeHtml(params.documentName);
  const safeReason = escapeHtml(params.reason);
  const safeInstructions = params.instructions ? escapeHtml(params.instructions) : '';
  const safeDue = params.dueDate ? escapeHtml(params.dueDate) : '';
  const safeRequester = params.requestedByName ? escapeHtml(params.requestedByName) : 'Care Team / Reviewer';
  const uploadUrl = `${params.appBaseUrl.replace(/\/$/, '')}/documents`;

  const textLines = [
    `Hello ${name},`,
    '',
    `Additional documentation has been requested for prior authorization ${params.paNumber}.`,
    `Requested by: ${params.requestedByName || 'Care Team / Reviewer'}`,
    `Document needed: ${params.documentName}`,
    `Reason: ${params.reason}`,
    params.instructions ? `Instructions: ${params.instructions}` : '',
    params.dueDate ? `Due date: ${params.dueDate}` : '',
    '',
    `Please sign in securely to upload the requested PDF document (do not reply with medical attachments):`,
    uploadUrl
  ].filter(Boolean);

  return {
    subject: `Additional Document Requested for ${params.paNumber}: ${params.documentName}`,
    text: textLines.join('\n'),
    html: wrapEmailLayout({
      preheader: `Please sign in to upload "${params.documentName}" for authorization ${params.paNumber}.`,
      heading: 'Additional Document Requested',
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 16px 0;"><strong>${safeRequester}</strong> requested an additional document for your prior authorization request. For your privacy, please upload the file inside AuthFlow AI rather than emailing it.</p>
        <div style="padding:14px 16px;background-color:#fffbeb;border-left:4px solid #d97706;border-radius:6px;font-size:13px;color:#334155;">
          <div style="margin-bottom:6px;"><strong>Authorization Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>
          <div style="margin-bottom:6px;"><strong>Requested Document:</strong> ${safeDoc}</div>
          <div style="margin-bottom:6px;"><strong>Reason:</strong> ${safeReason}</div>
          ${safeInstructions ? `<div style="margin-bottom:6px;"><strong>Instructions:</strong> ${safeInstructions}</div>` : ''}
          ${safeDue ? `<div><strong>Due Date:</strong> ${safeDue}</div>` : ''}
        </div>
        <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;">Authentication is required before viewing or uploading any document.</p>
      `,
      ctaLabel: 'Sign In & Upload Document',
      ctaUrl: uploadUrl
    })
  };
}

export function buildDocumentUploadConfirmationEmailTemplate(params: {
  recipientName: string;
  documentTitle: string;
  paNumber?: string | null;
  appBaseUrl: string;
}) {
  const name = params.recipientName.trim() || 'User';
  const safeName = escapeHtml(name);
  const safeTitle = escapeHtml(params.documentTitle);
  const safePa = params.paNumber ? escapeHtml(params.paNumber) : '';
  const docsUrl = `${params.appBaseUrl.replace(/\/$/, '')}/documents`;

  return {
    subject: `Document Upload Confirmed${params.paNumber ? ` (${params.paNumber})` : ''}`,
    text: `Hello ${name},\n\nYour document "${params.documentTitle}" has been uploaded securely to AuthFlow AI${params.paNumber ? ` for authorization ${params.paNumber}` : ''}.\n\nView your documents after signing in: ${docsUrl}`,
    html: wrapEmailLayout({
      preheader: `Your document "${params.documentTitle}" is securely stored in AuthFlow AI.`,
      heading: 'Document Upload Confirmed',
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">Your document <strong>${safeTitle}</strong> has been securely uploaded to AuthFlow AI${safePa ? ` and associated with authorization <strong style="font-family:ui-monospace,monospace;">${safePa}</strong>` : ''}.</p>
        <p style="margin:0;font-size:12px;color:#64748b;">No document files are attached to this email. Sign in to review or download your records anytime.</p>
      `,
      ctaLabel: 'Open Documents',
      ctaUrl: docsUrl
    })
  };
}

export function buildReviewerDocumentUploadedEmailTemplate(params: {
  recipientName: string;
  uploaderName: string;
  documentTitle: string;
  requestedDocumentName?: string | null;
  paNumber?: string | null;
  appBaseUrl: string;
}) {
  const name = params.recipientName.trim() || 'Reviewer';
  const safeName = escapeHtml(name);
  const safeUploader = escapeHtml(params.uploaderName || 'A user');
  const safeTitle = escapeHtml(params.documentTitle);
  const safeReq = params.requestedDocumentName ? escapeHtml(params.requestedDocumentName) : '';
  const safePa = params.paNumber ? escapeHtml(params.paNumber) : '';
  const targetUrl = `${params.appBaseUrl.replace(/\/$/, '')}/documents`;

  return {
    subject: `Requested Document Uploaded${params.paNumber ? `: ${params.paNumber}` : ''}`,
    text: `Hello ${name},\n\n${params.uploaderName || 'A user'} uploaded "${params.documentTitle}"${params.requestedDocumentName ? ` in response to your request for "${params.requestedDocumentName}"` : ''}${params.paNumber ? ` (Reference: ${params.paNumber})` : ''}.\n\nSign in to AuthFlow AI to review it: ${targetUrl}`,
    html: wrapEmailLayout({
      preheader: `New document uploaded${params.paNumber ? ` for ${params.paNumber}` : ''}.`,
      heading: 'Requested Document Uploaded',
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;"><strong>${safeUploader}</strong> uploaded a new document inside AuthFlow AI.</p>
        <div style="padding:14px 16px;background-color:#f0fdfa;border-left:4px solid #0f766e;border-radius:6px;font-size:13px;color:#334155;">
          ${safePa ? `<div style="margin-bottom:6px;"><strong>Authorization Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>` : ''}
          ${safeReq ? `<div style="margin-bottom:6px;"><strong>Fulfilled Request:</strong> ${safeReq}</div>` : ''}
          <div><strong>Uploaded File Title:</strong> ${safeTitle}</div>
        </div>
        <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;">Sign in to preview this file securely. Documents are never attached to notification emails.</p>
      `,
      ctaLabel: 'Review in AuthFlow AI',
      ctaUrl: targetUrl
    })
  };
}

export type AuthorizationEmailEvent =
  | 'SUBMITTED'
  | 'APPROVED'
  | 'DENIED'
  | 'ADDITIONAL_INFORMATION_REQUIRED';

export function buildAuthorizationEventEmailTemplate(params: {
  eventType: AuthorizationEmailEvent;
  recipientName: string;
  paNumber: string;
  procedureName?: string;
  patientName?: string;
  reason?: string;
  appBaseUrl: string;
}) {
  const name = params.recipientName.trim() || 'Team Member';
  const safeName = escapeHtml(name);
  const safePa = escapeHtml(params.paNumber);
  const safeProc = escapeHtml(params.procedureName || 'Clinical procedure');
  const safePatient = params.patientName ? escapeHtml(params.patientName) : '';
  const safeReason = params.reason ? escapeHtml(params.reason) : '';

  const copy: Record<AuthorizationEmailEvent, { subject: string; heading: string; lead: string; accent: string }> = {
    SUBMITTED: {
      subject: `Prior Authorization Submitted: ${params.paNumber}`,
      heading: `Authorization Request Submitted`,
      lead: `Prior authorization request ${params.paNumber} has been submitted and entered the review queue.`,
      accent: '#0f766e'
    },
    APPROVED: {
      subject: `Prior Authorization Approved: ${params.paNumber}`,
      heading: `Authorization Request Approved`,
      lead: `Good news — prior authorization request ${params.paNumber} has been approved.`,
      accent: '#047857'
    },
    DENIED: {
      subject: `Prior Authorization Update (Denied): ${params.paNumber}`,
      heading: `Authorization Request Denied`,
      lead: `Prior authorization request ${params.paNumber} was denied following clinical review.`,
      accent: '#be123c'
    },
    ADDITIONAL_INFORMATION_REQUIRED: {
      subject: `Action Required for Prior Authorization: ${params.paNumber}`,
      heading: `Additional Information Required`,
      lead: `A reviewer requested supplemental documentation before completing authorization ${params.paNumber}.`,
      accent: '#b45309'
    }
  };

  const meta = copy[params.eventType];
  const detailRows = [
    `<div style="margin-bottom:6px;"><strong>Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>`,
    safePatient ? `<div style="margin-bottom:6px;"><strong>Patient:</strong> ${safePatient}</div>` : '',
    `<div style="margin-bottom:6px;"><strong>Procedure:</strong> ${safeProc}</div>`,
    safeReason ? `<div><strong>Notes:</strong> ${safeReason}</div>` : ''
  ]
    .filter(Boolean)
    .join('');

  return {
    subject: meta.subject,
    text: `Hello ${name},\n\n${meta.lead}\nReference: ${params.paNumber}\nProcedure: ${params.procedureName || 'Clinical procedure'}${params.reason ? `\nNotes: ${params.reason}` : ''}\n\nReview details in AuthFlow AI: ${params.appBaseUrl}/authorizations`,
    html: wrapEmailLayout({
      preheader: meta.lead,
      heading: meta.heading,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 16px 0;">${escapeHtml(meta.lead)}</p>
        <div style="padding:14px 16px;background-color:#f8fafc;border-left:4px solid ${meta.accent};border-radius:6px;font-size:13px;color:#334155;">
          ${detailRows}
        </div>
      `,
      ctaLabel: 'View Request Details',
      ctaUrl: `${params.appBaseUrl.replace(/\/$/, '')}/authorizations`
    })
  };
}

export function buildSecurityEventEmailTemplate(params: {
  recipientName: string;
  eventTitle: string;
  summary: string;
  appBaseUrl: string;
}) {
  const safeName = escapeHtml(params.recipientName || 'User');
  return {
    subject: `AuthFlow AI Security Notice: ${params.eventTitle}`,
    text: `Hello ${params.recipientName || 'User'},\n\n${params.eventTitle}\n${params.summary}\n\nIf you did not authorize this change, please contact an administrator immediately.\n${params.appBaseUrl}`,
    html: wrapEmailLayout({
      preheader: params.summary,
      heading: params.eventTitle,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">${escapeHtml(params.summary)}</p>
        <p style="margin:0;font-size:12px;color:#64748b;">If you did not expect this account change, please contact your AuthFlow AI administrator immediately.</p>
      `,
      ctaLabel: 'Open AuthFlow AI',
      ctaUrl: params.appBaseUrl
    })
  };
}

export function buildAnnouncementEmailTemplate(params: {
  recipientName: string;
  title: string;
  message: string;
  appBaseUrl: string;
}) {
  const safeName = escapeHtml(params.recipientName || 'Team Member');
  return {
    subject: `AuthFlow AI Announcement: ${params.title}`,
    text: `Hello ${params.recipientName || 'Team Member'},\n\n${params.title}\n\n${params.message}\n\n${params.appBaseUrl}`,
    html: wrapEmailLayout({
      preheader: params.title,
      heading: params.title,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0;white-space:pre-line;">${escapeHtml(params.message)}</p>
      `,
      ctaLabel: 'Open Dashboard',
      ctaUrl: params.appBaseUrl
    })
  };
}

export interface EmailSendResult {
  sent: boolean;
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  code?: string;
  responseCode?: number;
  command?: string;
  error?: string;
}

export async function trySendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    console.warn('[AuthFlow Email] SMTP_NOT_CONFIGURED — skipping email delivery');
    return { sent: false, code: 'SMTP_NOT_CONFIGURED', error: 'SMTP_NOT_CONFIGURED' };
  }
  try {
    const info = await sendEmailMessage(params);
    return {
      sent: true,
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected
    };
  } catch (err) {
    const e = err as Record<string, any> | null;
    const code = typeof e?.code === 'string' ? e.code : 'SMTP_SEND_FAILED';
    const responseCode = typeof e?.responseCode === 'number' ? e.responseCode : undefined;
    const command = typeof e?.command === 'string' ? e.command : undefined;
    const message = typeof e?.message === 'string' ? e.message : 'SMTP_SEND_FAILED';
    console.warn('[AuthFlow Email] Delivery failed', { code, responseCode, command, message });
    return { sent: false, code, responseCode, command, error: message };
  }
}
