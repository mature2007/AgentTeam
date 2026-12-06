export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentId = 'orange' | 'blue' | 'green' | 'purple';

export const THEME_LABEL: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
};

export const ACCENT_META: Record<AccentId, { label: string; color: string }> = {
  orange: { label: '橙', color: '#c96442' },
  blue: { label: '蓝', color: '#3b6fd4' },
  green: { label: '绿', color: '#4c7a3d' },
  purple: { label: '紫', color: '#7a4a8a' },
};

export function readTheme(): ThemeMode {
  try {
    const v = localStorage.getItem('wda_theme');
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* 本地存储不可用 */
  }
  return 'light';
}

export function readAccent(): AccentId {
  try {
    const v = localStorage.getItem('wda_accent');
    if (v === 'orange' || v === 'blue' || v === 'green' || v === 'purple') return v;
  } catch {
    /* 本地存储不可用 */
  }
  return 'orange';
}

function prefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return prefersDark() ? 'dark' : 'light';
  return mode;
}

export function applyTheme(mode: ThemeMode, accent: AccentId): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(mode);
  if (accent === 'orange') delete root.dataset.accent;
  else root.dataset.accent = accent;
  try {
    localStorage.setItem('wda_theme', mode);
    localStorage.setItem('wda_accent', accent);
  } catch {
    /* 本地存储不可用 */
  }
}

let systemBound = false;

export function initTheme(): { mode: ThemeMode; accent: AccentId } {
  const mode = readTheme();
  const accent = readAccent();
  applyTheme(mode, accent);
  if (!systemBound) {
    systemBound = true;
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (readTheme() === 'system') applyTheme('system', readAccent());
      });
    } catch {
      /* 老浏览器没有 addEventListener */
    }
  }
  return { mode, accent };
}
