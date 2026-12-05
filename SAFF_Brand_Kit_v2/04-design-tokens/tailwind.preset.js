// SAFF صفّ — Tailwind preset (Tailwind v3; in v4 load it with @config "./tailwind.preset.js")
// Usage (tailwind.config.js): module.exports = { presets: [require('./tailwind.preset.js')], ... }
// Colours point at the CSS variables in tokens.css, so the light theme works automatically.
module.exports = {
  theme: {
    extend: {
      colors: {
        lime: { DEFAULT: '#A6FF00', ink: 'var(--saff-lime-ink)' },
        'on-lime': '#0B0B0F',
        midnight: '#0B0B0F',
        graphite: '#777B84',
        surface: { DEFAULT: 'var(--saff-surface)', raised: 'var(--saff-surface-raised)' },
        ink: 'var(--saff-ink)',
        muted: 'var(--saff-muted)',
        line: 'var(--saff-border)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        arabic: ['"IBM Plex Sans Arabic"', '"Plus Jakarta Sans"', 'sans-serif'],
      },
      borderRadius: { sm: '8px', md: '16px', lg: '24px', bar: '999px' },
      letterSpacing: { display: '-0.045em', tight2: '-0.02em', label: '0.1em' },
      transitionTimingFunction: { 'saff-out': 'cubic-bezier(.2,.8,.2,1)', 'saff-bounce': 'cubic-bezier(.2,1.3,.4,1)' },
    },
  },
};
