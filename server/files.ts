import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { extractText } from 'unpdf';

export interface ProcessedUpload {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'document' | 'text' | 'spreadsheet';
  extractedText: string;
  previewDataUrl: string;
}

const ALLOWED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif',
  'pdf', 'docx', 'xlsx', 'xls', 'csv',
  'txt', 'json', 'md', 'html', 'htm',
  'js', 'ts', 'tsx', 'jsx', 'py', 'css', 'sql', 'xml', 'yaml', 'yml',
]);

const TEXT_EXTENSIONS = new Set([
  'txt', 'json', 'md', 'html', 'htm', 'csv',
  'js', 'ts', 'tsx', 'jsx', 'py', 'css', 'sql', 'xml', 'yaml', 'yml',
]);

const IMAGE_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
]);

export function validateFileExtension(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Type de fichier non autorisé (.${ext || 'inconnu'}).`);
  }
  return ext;
}

export async function processUploadedFile(params: {
  filename: string;
  mimeType: string;
  base64Data: string;
  maxBytes: number;
}): Promise<ProcessedUpload> {
  const cleanName = params.filename.replace(/[^\w.\- ()À-ÿ]/g, '_').slice(0, 120) || 'fichier';
  const ext = validateFileExtension(cleanName);
  const rawBase64 = params.base64Data.includes(',')
    ? params.base64Data.split(',')[1]
    : params.base64Data;

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Fichier vide.');
  }
  if (buffer.length > params.maxBytes) {
    const maxMb = Math.round(params.maxBytes / (1024 * 1024));
    throw new Error(`Le fichier "${cleanName}" dépasse la limite autorisée de ${maxMb} Mo.`);
  }

  // Image handling
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || IMAGE_MIMES.has(params.mimeType)) {
    const safeMime = IMAGE_MIMES.has(params.mimeType)
      ? params.mimeType
      : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    return {
      filename: cleanName,
      mimeType: safeMime,
      sizeBytes: buffer.length,
      kind: 'image',
      extractedText: `[Image jointe : ${cleanName} (${Math.round(buffer.length / 1024)} Ko)]`,
      previewDataUrl: `data:${safeMime};base64,${buffer.toString('base64')}`,
    };
  }

  // PDF extraction
  if (ext === 'pdf' || params.mimeType === 'application/pdf') {
    let text = '';
    try {
      const parsed = await extractText(new Uint8Array(buffer), { mergePages: true });
      text = Array.isArray(parsed.text) ? parsed.text.join('\n\n') : String(parsed.text || '');
    } catch (err) {
      console.error('PDF extraction error:', err);
      text = '[Extraction PDF partielle : impossible de lire certains flux compressés.]';
    }
    return {
      filename: cleanName,
      mimeType: 'application/pdf',
      sizeBytes: buffer.length,
      kind: 'document',
      extractedText: text.trim().slice(0, 60000),
      previewDataUrl: '',
    };
  }

  // DOCX extraction
  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return {
      filename: cleanName,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: buffer.length,
      kind: 'document',
      extractedText: (result.value || '').trim().slice(0, 60000),
      previewDataUrl: '',
    };
  }

  // XLSX / XLS / CSV spreadsheets
  if (ext === 'xlsx' || ext === 'xls') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sections: string[] = [];
    for (const sheetName of workbook.SheetNames.slice(0, 8)) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      sections.push(`### Feuille : ${sheetName}\n${csv}`);
    }
    return {
      filename: cleanName,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: buffer.length,
      kind: 'spreadsheet',
      extractedText: sections.join('\n\n').trim().slice(0, 60000),
      previewDataUrl: '',
    };
  }

  // Plain text / JSON / MD / HTML / CSV / Code
  if (TEXT_EXTENSIONS.has(ext)) {
    const decoded = buffer.toString('utf8');
    return {
      filename: cleanName,
      mimeType: params.mimeType || 'text/plain',
      sizeBytes: buffer.length,
      kind: ext === 'csv' ? 'spreadsheet' : 'text',
      extractedText: decoded.slice(0, 60000),
      previewDataUrl: '',
    };
  }

  throw new Error('Format de fichier non pris en charge.');
}
