import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#1a1a1a',
        panel: '#2a2a2a',
        accent: '#3b82f6',
        ink: {
          primary: '#f3f4f6',
          secondary: '#cbd5e1',
          muted: '#a3a3a3',
        },
      },
      zIndex: {
        '60': '60',
        '70': '70',
        '80': '80',
        confirm: '60',
      },
    }
  },
  plugins: []
} satisfies Config
