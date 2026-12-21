export function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripControlChars(text: string | null | undefined): string {
  return String(text ?? '').replace(/[\r\n\x00-\x1f\x7f]+/g, '');
}

export function isHttpsUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeRelativePath(path: string | null | undefined): string {
  const cleaned = stripControlChars(path).trim();
  if (!cleaned || cleaned.startsWith('//') || cleaned.includes('\\')) {
    return '/';
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    return '/';
  }
  const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  if (normalized.startsWith('//')) {
    return '/';
  }
  try {
    const parsed = new URL(normalized, 'https://levelupcleaning.ca');
    if (parsed.origin !== 'https://levelupcleaning.ca') {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/';
  }
}
