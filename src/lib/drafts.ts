const DRAFT_PREFIX = 'livro_digital_draft_';
const TERMINAL_KEY = 'livro_digital_terminal_name';

export function getSavedTerminal(): string {
  try {
    return localStorage.getItem(TERMINAL_KEY) || 'RECEPÇÃO 01';
  } catch {
    return 'RECEPÇÃO 01';
  }
}

export function saveTerminal(name: string): void {
  try {
    localStorage.setItem(TERMINAL_KEY, name.trim().slice(0, 60) || 'RECEPÇÃO 01');
  } catch {
    // ignore
  }
}

export function saveDraft<T>(key: string, data: T): void {
  try {
    localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify({ data, savedAt: new Date().toISOString() }));
  } catch {
    // ignore quota errors
  }
}

export function loadDraft<T>(key: string): { data: T; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as { data: T; savedAt: string };
  } catch {
    return null;
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // ignore
  }
}
