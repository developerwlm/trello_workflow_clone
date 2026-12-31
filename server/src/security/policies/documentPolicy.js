export const ALLOWED_DOCUMENT_TYPES = Object.freeze([
  'attachment_pdf',
  'invoice_pdf',
  'contract_pdf',
  'compliance_pdf',
  'other_pdf',
]);

export const DOCUMENT_STATUSES = Object.freeze([
  'pending_verification',
  'verified',
  'quarantined',
  'deleted',
]);

export const DOCUMENT_ACCESS_POLICIES = Object.freeze([
  'board_member',
  'board_owner',
  'workspace_admin',
]);

export const ALLOWED_EXTENSIONS = Object.freeze(['.pdf']);
export const ALLOWED_MIME_TYPES = Object.freeze(['application/pdf']);

export const SUSPICIOUS_PDF_TOKENS = Object.freeze([
  '/JavaScript',
  '/JS',
  '/Launch',
  '/RichMedia',
  '/OpenAction',
  '/AA',
  '/SubmitForm',
  '/ImportData',
]);

export function getDocumentSecurityHeaders({ disposition = 'inline', filename = 'document.pdf' } = {}) {
  const safeName = String(filename || 'document.pdf')
    .replace(/["\\\r\n]/g, '_')
    .replace(/[^a-zA-Z0-9._ -]/g, '_');

  return {
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    'X-Frame-Options': 'DENY',
    'Content-Disposition': `${disposition}; filename="${safeName}"`,
  };
}

export default {
  ALLOWED_DOCUMENT_TYPES,
  DOCUMENT_STATUSES,
  DOCUMENT_ACCESS_POLICIES,
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  SUSPICIOUS_PDF_TOKENS,
  getDocumentSecurityHeaders,
};
