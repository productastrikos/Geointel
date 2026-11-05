const KEY = 'astrikos-theme';

export type ThemeMode = 'dark' | 'light';

export function applyTheme(mode: ThemeMode) {
  document.body.setAttribute('data-theme', mode);
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* per §18: localStorage is a per-viewer convenience only */
  }
}

export function initTheme(): ThemeMode {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* ignore */
  }
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  const mode: ThemeMode = (saved as ThemeMode) || (prefersLight ? 'light' : 'dark');
  applyTheme(mode);
  return mode;
}
