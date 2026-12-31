import path from 'path';
import AppError from '../../utils/AppError.js';
import {
  ALLOWED_DOCUMENT_TYPES,
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  SUSPICIOUS_PDF_TOKENS,
} from '../policies/documentPolicy.js';
import securityConfig from '../policies/securityConfiguration.js';

const DANGEROUS_SECONDARY_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.js',
  '.mjs',
  '.vbs',
  '.scr',
  '.pif',
  '.com',
  '.jar',
  '.php',
  '.py',
  '.rb',
  '.html',
  '.htm',
  '.svg',
]);

export function sanitizeOriginalFilename(rawName) {
  const str = String(rawName || '').trim();
  if (!str) {
    throw new AppError('Filename is required', 400);
  }
  if (str.includes('\0') || str.includes('..') || str.includes('/') || str.includes('\\')) {
    throw new AppError('Invalid or unsafe filename rejected', 400);
  }

  const base = path.basename(str).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!base || base.length > 255) {
    throw new AppError('Filename length is invalid', 400);
  }

  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw new AppError('Only PDF (.pdf) documents are allowed in the secure vault', 400);
  }

  // Reject double extensions like invoice.pdf.exe or shell.exe.pdf
  const segments = base.toLowerCase().split('.');
  if (segments.length > 2) {
    for (let i = 1; i < segments.length - 1; i += 1) {
      if (DANGEROUS_SECONDARY_EXTENSIONS.has(`.${segments[i]}`)) {
        throw new AppError('Double-extension executable filename rejected', 400);
      }
    }
  }

  return base;
}

export function validatePdfUpload({
  buffer,
  filename,
  mimeType = '',
  documentType = 'attachment_pdf',
}) {
  if (!ALLOWED_DOCUMENT_TYPES.includes(documentType)) {
    throw new AppError('Unsupported document type', 400);
  }

  const cleanFilename = sanitizeOriginalFilename(filename);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Uploaded document is empty', 400);
  }

  if (buffer.length > securityConfig.maxDocumentSizeBytes) {
    throw new AppError(
      `Document exceeds maximum allowed size (${Math.round(
        securityConfig.maxDocumentSizeBytes / (1024 * 1024)
      )} MB)`,
      413
    );
  }

  if (mimeType) {
    const cleanMime = String(mimeType).split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(cleanMime)) {
      throw new AppError('MIME type mismatch: expected application/pdf', 400);
    }
  }

  // Inspect actual file bytes for PDF header signature within first 1024 bytes
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  const pdfHeaderIdx = headerSlice.indexOf('%PDF-');
  if (pdfHeaderIdx === -1 || !/^%PDF-1\.[0-7]|^%PDF-2\.0/.test(headerSlice.slice(pdfHeaderIdx))) {
    throw new AppError('Invalid file signature: content is not a valid PDF document', 400);
  }

  // Verify basic PDF structure (must contain EOF marker and at least one PDF object or xref/trailer)
  const tailSlice = buffer
    .subarray(Math.max(0, buffer.length - 4096), buffer.length)
    .toString('latin1');
  if (!tailSlice.includes('%%EOF')) {
    throw new AppError('Malformed PDF structure: missing %%EOF marker', 400);
  }

  const fullTextLatin1 = buffer.toString('latin1');
  if (!fullTextLatin1.includes('obj') || !fullTextLatin1.includes('endobj')) {
    throw new AppError('Malformed PDF structure: missing PDF object definitions', 400);
  }

  // Scan for active/scripting PDF tokens; trigger quarantine rather than trusting blindly
  const suspiciousSignals = [];
  for (const token of SUSPICIOUS_PDF_TOKENS) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`${escaped}(?![A-Za-z])`);
    if (regex.test(fullTextLatin1)) {
      suspiciousSignals.push(token);
    }
  }

  return {
    cleanFilename,
    mimeType: 'application/pdf',
    fileSize: buffer.length,
    documentType,
    suspiciousSignals,
  };
}

export default {
  sanitizeOriginalFilename,
  validatePdfUpload,
};
