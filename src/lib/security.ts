import DOMPurify from 'dompurify';

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'msi', 'scr', 'vbs', 'ps1', 'com', 'pif', 'hta',
]);

export const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB hard limit
export const LARGE_FILE_WARNING_BYTES = 25 * 1024 * 1024; // 25 MB warning

export function safeUrl(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'u', 's', 'code', 'pre', 'blockquote',
      'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'a', 'input', 'label', 'span', 'div',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'type', 'checked', 'data-type', 'data-checked', 'class'],
    ALLOW_DATA_ATTR: false,
  });
}

export function extractUrls(text: string): string[] {
  if (!text) return [];
  const regex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
  const matches = text.match(regex) ?? [];
  const unique = new Set<string>();
  for (const m of matches) {
    const valid = safeUrl(m);
    if (valid) unique.add(valid);
  }
  return Array.from(unique);
}

export interface FileValidationResult {
  valid: boolean;
  warning?: string;
  error?: string;
}

export function validateFile(file: { name: string; size: number; type?: string }): FileValidationResult {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Blocked potentially unsafe executable file type (.${ext}).`,
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File "${file.name}" exceeds the 500 MB upload limit.`,
    };
  }
  if (file.size > LARGE_FILE_WARNING_BYTES) {
    return {
      valid: true,
      warning: `Large file (${(file.size / (1024 * 1024)).toFixed(1)} MB) will consume shared Google Drive quota.`,
    };
  }
  return { valid: true };
}

export async function computeFileHash(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function compressImage(
  file: File,
  maxWidth = 1920,
  quality = 0.82
): Promise<{ file: File; compressed: boolean }> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    return { file, compressed: false };
  }
  if (file.size < 150 * 1024) {
    return { file, compressed: false };
  }

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ file, compressed: false });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve({ file, compressed: false });
            return;
          }
          const compressedFile = new File([blob], file.name, {
            type: 'image/webp',
            lastModified: Date.now(),
          });
          resolve({ file: compressedFile, compressed: true });
        },
        'image/webp',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ file, compressed: false });
    };
    img.src = url;
  });
}
