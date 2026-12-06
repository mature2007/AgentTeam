/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'var(--paper)',
        sidebar: 'var(--sidebar)',
        panel: 'var(--panel)',
        hover: 'var(--hover)',
        active: 'var(--active)',
        ink: 'var(--ink)',
        'ink-2': 'var(--ink-2)',
        'ink-3': 'var(--ink-3)',
        line: 'var(--line)',
        'line-strong': 'var(--line-strong)',
        accent: 'var(--accent)',
        'accent-strong': 'var(--accent-strong)',
        'accent-soft': 'var(--accent-soft)',
        bubble: 'var(--bubble)',
        code: 'var(--code)',
        ok: 'var(--ok)',
        'ok-soft': 'var(--ok-soft)',
        'ok-line': 'var(--ok-line)',
        danger: 'var(--danger)',
        'danger-soft': 'var(--danger-soft)',
        'danger-line': 'var(--danger-line)',
        warn: 'var(--warn)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
        pill: '999px',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', '"PingFang SC"', '"Microsoft YaHei UI"', 'sans-serif'],
        serif: ['Georgia', '"Noto Serif SC"', '"Songti SC"', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', '"SF Mono"', 'Consolas', 'monospace'],
      },
      boxShadow: {
        soft: '0 1px 2px rgb(38 34 28 / 0.04), 0 8px 24px rgb(38 34 28 / 0.05)',
        card: '0 0 0 0.5px var(--line), 0 2px 8px rgb(38 34 28 / 0.04)',
      },
    },
  },
  plugins: [],
};
