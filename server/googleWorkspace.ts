import crypto from 'crypto';
import ExcelJS from 'exceljs';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const AUTHFLOW_DRIVE_FOLDER_NAME = 'AuthFlow AI';
export const TRACKING_SPREADSHEET_TITLE = 'AuthFlow AI Prior Authorization Tracker';

export function getDriveFolderUrl(folderId?: string | null): string | null {
  if (!folderId) return null;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export const SHEET_TABS = ['All Requests', 'Pending', 'Approved', 'Rejected'] as const;
export const SHEET_HEADERS = [
  'Request ID',
  'Patient Reference',
  'Hospital',
  'Doctor',
  'Submission Date',
  'Status',
  'Last Updated'
] as const;

export class GoogleWorkspaceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'GOOGLE_API_ERROR') {
    super(message);
    this.name = 'GoogleWorkspaceError';
    this.status = status;
    this.code = code;
  }
}

export interface DriveFolderInfo {
  id: string;
  name: string;
}

export interface DriveUploadedFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  folderId: string;
}

export interface AuthorizationSheetRowInput {
  paNumber: string;
  patientMrn?: string | null;
  patientName?: string | null;
  hospitalName?: string | null;
  doctorName?: string | null;
  requestedDate?: string | null;
  status: string;
  updatedAt?: string | null;
}

export interface SheetsSyncResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  createdCount: number;
  updatedCount: number;
  totalRowsExported: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  syncedAt: string;
}

function buildAuthHeaders(accessToken: string, extra?: Record<string, string>): Record<string, string> {
  const token = String(accessToken || '').trim();
  if (!token) {
    throw new GoogleWorkspaceError(
      'Google Workspace connection is required. Please connect your Google account to continue.',
      401,
      'GOOGLE_TOKEN_MISSING'
    );
  }
  return {
    Authorization: `Bearer ${token}`,
    ...extra
  };
}

async function parseGoogleFailure(response: Response, fallback: string): Promise<GoogleWorkspaceError> {
  let msg = fallback;
  let code = 'GOOGLE_API_ERROR';
  try {
    const body = (await response.json()) as any;
    const rawMsg = body?.error?.message || body?.message;
    if (rawMsg && typeof rawMsg === 'string') {
      msg = rawMsg;
    }
  } catch {
    // ignore non-JSON body
  }

  if (response.status === 401) {
    code = 'GOOGLE_TOKEN_EXPIRED';
    msg = 'Your Google Workspace session has expired. Please reconnect your Google account.';
  } else if (response.status === 403) {
    code = 'GOOGLE_SCOPE_OR_PERMISSION_DENIED';
    if (!/insufficient|permission|scope|disabled|enabled/i.test(msg)) {
      msg = 'Google denied access. Ensure Google Drive and Sheets APIs are enabled and permissions were granted.';
    }
  } else if (response.status === 404) {
    code = 'GOOGLE_RESOURCE_NOT_FOUND';
  } else if (response.status === 429) {
    code = 'GOOGLE_QUOTA_EXCEEDED';
    msg = 'Google API rate limit reached. Please wait a moment and try again.';
  }

  return new GoogleWorkspaceError(msg, response.status, code);
}

/**
 * Finds or creates the private "AuthFlow AI" folder in the connected user's Google Drive.
 * Never grants public/anyone sharing permissions.
 */
export async function findOrCreateAuthFlowFolder(accessToken: string): Promise<DriveFolderInfo> {
  const query = encodeURIComponent(
    `name = '${AUTHFLOW_DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=5&spaces=drive`,
    { headers: buildAuthHeaders(accessToken) }
  );

  if (!searchRes.ok) {
    throw await parseGoogleFailure(searchRes, 'Unable to access Google Drive folder.');
  }

  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return { id: searchData.files[0].id, name: searchData.files[0].name };
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: buildAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      name: AUTHFLOW_DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });

  if (!createRes.ok) {
    throw await parseGoogleFailure(createRes, 'Unable to create AuthFlow AI folder in Google Drive.');
  }

  const created = (await createRes.json()) as { id: string; name: string };
  return { id: created.id, name: created.name };
}

/**
 * Uploads a PDF into the user's private AuthFlow AI Drive folder using multipart upload.
 */
export async function uploadPdfToDrive(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  buffer: Buffer;
}): Promise<DriveUploadedFile> {
  const boundary = `authflow_${crypto.randomBytes(12).toString('hex')}`;
  const metadata = JSON.stringify({
    name: params.fileName,
    mimeType: 'application/pdf',
    parents: [params.folderId]
  });

  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/pdf\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([head, params.buffer, tail]);

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size`,
    {
      method: 'POST',
      headers: buildAuthHeaders(params.accessToken, {
        'Content-Type': `multipart/related; boundary=${boundary}`
      }),
      body
    }
  );

  if (!res.ok) {
    throw await parseGoogleFailure(res, 'Failed to upload PDF document to Google Drive.');
  }

  const uploaded = (await res.json()) as { id: string; name: string; mimeType?: string; size?: string | number };
  return {
    id: uploaded.id,
    name: uploaded.name || params.fileName,
    mimeType: uploaded.mimeType || 'application/pdf',
    size: Number(uploaded.size || params.buffer.length),
    folderId: params.folderId
  };
}

export async function downloadDriveFile(accessToken: string, fileId: string): Promise<Buffer> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: buildAuthHeaders(accessToken)
  });

  if (!res.ok) {
    throw await parseGoogleFailure(res, 'Unable to download document from Google Drive.');
  }

  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(accessToken)
  });

  if (res.status === 404) {
    return;
  }
  if (!res.ok) {
    throw await parseGoogleFailure(res, 'Unable to remove document from Google Drive.');
  }
}

export async function createTrackingSpreadsheet(accessToken: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
}> {
  const createRes = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: buildAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      properties: { title: TRACKING_SPREADSHEET_TITLE },
      sheets: SHEET_TABS.map((title, idx) => ({
        properties: {
          sheetId: idx + 1,
          title,
          gridProperties: { frozenRowCount: 1, columnCount: SHEET_HEADERS.length }
        }
      }))
    })
  });

  if (!createRes.ok) {
    throw await parseGoogleFailure(createRes, 'Unable to create AuthFlow AI tracking spreadsheet.');
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number } }>;
  };

  // Apply readable header styling and column widths (non-fatal if formatting call fails)
  try {
    const sheetIds = (created.sheets || [])
      .map(s => s.properties?.sheetId)
      .filter((id): id is number => typeof id === 'number');
    const colWidths = [140, 150, 260, 190, 130, 210, 130];
    const formatRequests: any[] = [];
    for (const sheetId of sheetIds) {
      formatRequests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: SHEET_HEADERS.length
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.04, green: 0.09, blue: 0.16 },
              textFormat: {
                foregroundColor: { red: 1, green: 1, blue: 1 },
                bold: true,
                fontSize: 10
              },
              verticalAlignment: 'MIDDLE'
            }
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)'
        }
      });
      colWidths.forEach((pixelSize, colIdx) => {
        formatRequests.push({
          updateDimensionProperties: {
            range: {
              sheetId,
              dimension: 'COLUMNS',
              startIndex: colIdx,
              endIndex: colIdx + 1
            },
            properties: { pixelSize },
            fields: 'pixelSize'
          }
        });
      });
    }
    if (formatRequests.length > 0) {
      await fetch(`${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`, {
        method: 'POST',
        headers: buildAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requests: formatRequests })
      });
    }
  } catch {
    // Non-fatal formatting failure
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    spreadsheetTitle: created.properties?.title || TRACKING_SPREADSHEET_TITLE
  };
}

function maskPatientReference(row: AuthorizationSheetRowInput): string {
  const mrn = String(row.patientMrn || '').trim();
  if (mrn) return mrn;
  const name = String(row.patientName || '').trim();
  if (!name) return 'N/A';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return `${parts[0][0]}***`;
  return `${parts[0][0]}. ${parts[parts.length - 1][0]}***`;
}

function formatDateIso(raw?: string | null): string {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toISOString().slice(0, 10);
}

function toSheetRow(row: AuthorizationSheetRowInput): string[] {
  return [
    row.paNumber,
    maskPatientReference(row),
    String(row.hospitalName || '—'),
    String(row.doctorName || '—'),
    formatDateIso(row.requestedDate),
    String(row.status || 'SUBMITTED'),
    formatDateIso(row.updatedAt || row.requestedDate)
  ];
}

function isPendingStatus(status: string): boolean {
  return ![
    'APPROVED',
    'DENIED',
    'COMPLETED',
    'SCHEDULED'
  ].includes(String(status || '').toUpperCase());
}

function isApprovedStatus(status: string): boolean {
  return ['APPROVED', 'SCHEDULED', 'COMPLETED'].includes(String(status || '').toUpperCase());
}

function isRejectedStatus(status: string): boolean {
  return String(status || '').toUpperCase() === 'DENIED';
}

function buildRowMap(records: AuthorizationSheetRowInput[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const r of records) {
    if (!r.paNumber) continue;
    map.set(String(r.paNumber).trim().toUpperCase(), toSheetRow(r));
  }
  return map;
}

/**
 * Synchronizes authorization records into the 4 spreadsheet tabs without creating duplicate rows.
 * Matches existing rows in "All Requests" by Request ID (paNumber) to count inserts vs in-place updates.
 */
export async function syncAuthorizationsToSpreadsheet(params: {
  accessToken: string;
  spreadsheetId: string;
  records: AuthorizationSheetRowInput[];
}): Promise<SheetsSyncResult> {
  const { accessToken, spreadsheetId, records } = params;

  // Read existing "All Requests" column A:G to deduplicate and compute created vs updated counts
  const existingRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent("'All Requests'!A1:G5000")}`,
    { headers: buildAuthHeaders(accessToken) }
  );

  let existingRowsByPa = new Map<string, string[]>();
  if (existingRes.ok) {
    const existingData = (await existingRes.json()) as { values?: string[][] };
    const values = existingData.values || [];
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      const pa = String(row?.[0] || '').trim().toUpperCase();
      if (pa) existingRowsByPa.set(pa, row);
    }
  } else if (existingRes.status === 401 || existingRes.status === 403) {
    throw await parseGoogleFailure(existingRes, 'Unable to read existing Google Sheet rows.');
  } else if (existingRes.status === 404) {
    throw await parseGoogleFailure(existingRes, 'Tracking spreadsheet was not found in Google Drive.');
  }

  let createdCount = 0;
  let updatedCount = 0;

  // Deduplicate incoming records by paNumber
  const incomingMap = buildRowMap(records);
  for (const [paKey, incomingRow] of incomingMap.entries()) {
    if (existingRowsByPa.has(paKey)) {
      updatedCount++;
    } else {
      createdCount++;
    }
    existingRowsByPa.set(paKey, incomingRow);
  }

  const allValues: string[][] = Array.from(existingRowsByPa.values()).sort((a, b) =>
    String(a[0]).localeCompare(String(b[0]))
  );
  const pendingValues = allValues.filter(r => isPendingStatus(r[5]));
  const approvedValues = allValues.filter(r => isApprovedStatus(r[5]));
  const rejectedValues = allValues.filter(r => isRejectedStatus(r[5]));

  // Clear tabs first so stale status rows never linger in the wrong status tab
  const clearRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: buildAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ranges: SHEET_TABS.map(tab => `'${tab}'!A1:G5000`)
      })
    }
  );
  if (!clearRes.ok) {
    throw await parseGoogleFailure(clearRes, 'Unable to prepare spreadsheet tabs for sync.');
  }

  const updateRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: buildAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: "'All Requests'!A1", values: [[...SHEET_HEADERS], ...allValues] },
          { range: "'Pending'!A1", values: [[...SHEET_HEADERS], ...pendingValues] },
          { range: "'Approved'!A1", values: [[...SHEET_HEADERS], ...approvedValues] },
          { range: "'Rejected'!A1", values: [[...SHEET_HEADERS], ...rejectedValues] }
        ]
      })
    }
  );

  if (!updateRes.ok) {
    throw await parseGoogleFailure(updateRes, 'Unable to write authorization rows to Google Sheets.');
  }

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    createdCount,
    updatedCount,
    totalRowsExported: allValues.length,
    pendingCount: pendingValues.length,
    approvedCount: approvedValues.length,
    rejectedCount: rejectedValues.length,
    syncedAt: new Date().toISOString()
  };
}

/**
 * Generates a valid Microsoft Excel (.xlsx) workbook buffer from live authorization records.
 * Contains tabs: All Requests, Pending, Approved, Rejected with masked patient references.
 */
export async function buildAuthorizationsExcelBuffer(
  records: AuthorizationSheetRowInput[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AuthFlow AI';
  workbook.created = new Date();
  workbook.title = TRACKING_SPREADSHEET_TITLE;

  const deduped = Array.from(buildRowMap(records).values()).sort((a, b) =>
    String(a[0]).localeCompare(String(b[0]))
  );

  const tabData: Array<{ name: string; rows: string[][] }> = [
    { name: 'All Requests', rows: deduped },
    { name: 'Pending', rows: deduped.filter(r => isPendingStatus(r[5])) },
    { name: 'Approved', rows: deduped.filter(r => isApprovedStatus(r[5])) },
    { name: 'Rejected', rows: deduped.filter(r => isRejectedStatus(r[5])) }
  ];

  const colWidths = [18, 18, 34, 24, 16, 26, 16];

  for (const tab of tabData) {
    const sheet = workbook.addWorksheet(tab.name, {
      views: [{ state: 'frozen', ySplit: 1 }]
    });

    const headerRow = sheet.addRow([...SHEET_HEADERS]);
    headerRow.height = 24;
    headerRow.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0B1628' }
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FF0D9488' } }
      };
    });

    for (const r of tab.rows) {
      const dataRow = sheet.addRow(r);
      dataRow.eachCell(cell => {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      });
    }

    colWidths.forEach((width, idx) => {
      sheet.getColumn(idx + 1).width = width;
    });

    if (tab.rows.length > 0) {
      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: SHEET_HEADERS.length }
      };
    }
  }

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

