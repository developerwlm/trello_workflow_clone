import AppError from '../../utils/AppError.js';
import securityConfig from '../policies/securityConfiguration.js';

const UPLOAD_OVERHEAD_BYTES = 128 * 1024;

function readRequestBodyBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new AppError('Document upload timed out', 408));
    }, 30000);

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        clearTimeout(timer);
        reject(
          new AppError(
            `Upload exceeds maximum limit (${Math.round(
              securityConfig.maxDocumentSizeBytes / (1024 * 1024)
            )} MB)`,
            413
          )
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

function parseMultipartFormData(rawBuffer, boundary) {
  const boundaryMarker = Buffer.from(`--${boundary}`);
  const fields = {};
  let file = null;

  let start = rawBuffer.indexOf(boundaryMarker);
  if (start === -1) {
    throw new AppError('Malformed multipart upload boundary', 400);
  }

  while (start !== -1) {
    const afterMarker = start + boundaryMarker.length;
    // End boundary "--"
    if (
      rawBuffer[afterMarker] === 0x2d &&
      rawBuffer[afterMarker + 1] === 0x2d
    ) {
      break;
    }

    let partStart = afterMarker;
    if (rawBuffer[partStart] === 0x0d && rawBuffer[partStart + 1] === 0x0a) {
      partStart += 2;
    }

    const nextBoundary = rawBuffer.indexOf(boundaryMarker, partStart);
    if (nextBoundary === -1) break;

    // Strip trailing CRLF before next boundary
    let partEnd = nextBoundary;
    if (rawBuffer[partEnd - 2] === 0x0d && rawBuffer[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }

    const headerEnd = rawBuffer.indexOf(Buffer.from('\r\n\r\n'), partStart);
    if (headerEnd !== -1 && headerEnd < partEnd) {
      const headerText = rawBuffer.subarray(partStart, headerEnd).toString('utf8');
      const bodyBuffer = rawBuffer.subarray(headerEnd + 4, partEnd);

      const dispMatch = /name="([^"]+)"/i.exec(headerText);
      const fileMatch = /filename="([^"]*)"/i.exec(headerText);
      const typeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(headerText);
      const fieldName = dispMatch ? dispMatch[1] : '';

      if (fileMatch) {
        file = {
          fieldName,
          filename: fileMatch[1],
          mimeType: typeMatch ? typeMatch[1].trim() : '',
          buffer: bodyBuffer,
        };
      } else if (fieldName) {
        fields[fieldName] = bodyBuffer.toString('utf8').trim();
      }
    }

    start = nextBoundary;
  }

  return { fields, file };
}

export async function extractPdfUploadPayload(req) {
  const contentType = String(req.headers['content-type'] || '');
  const maxAllowed = securityConfig.maxDocumentSizeBytes + UPLOAD_OVERHEAD_BYTES;

  if (contentType.toLowerCase().includes('multipart/form-data')) {
    const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
    const boundary = boundaryMatch?.[1] || boundaryMatch?.[2];
    if (!boundary) {
      throw new AppError('Missing multipart form boundary', 400);
    }

    const rawBuffer = await readRequestBodyBuffer(req, maxAllowed);
    const { fields, file } = parseMultipartFormData(rawBuffer, boundary);
    if (!file) {
      throw new AppError('PDF file is required', 400);
    }

    return {
      fields,
      filename: file.filename,
      mimeType: file.mimeType,
      buffer: file.buffer,
    };
  }

  if (
    contentType.toLowerCase().includes('application/pdf') ||
    contentType.toLowerCase().includes('application/octet-stream')
  ) {
    const rawBuffer = await readRequestBodyBuffer(req, securityConfig.maxDocumentSizeBytes + 1024);
    const filename = String(req.headers['x-document-filename'] || req.query.filename || '');
    return {
      fields: {
        cardId: String(req.headers['x-card-id'] || req.query.cardId || ''),
        documentType: String(req.headers['x-document-type'] || req.query.documentType || 'attachment_pdf'),
        accessPolicy: String(req.headers['x-access-policy'] || req.query.accessPolicy || 'board_member'),
      },
      filename,
      mimeType: contentType,
      buffer: rawBuffer,
    };
  }

  throw new AppError(
    'Unsupported upload Content-Type: expected multipart/form-data or application/pdf',
    415
  );
}

export default {
  extractPdfUploadPayload,
};
