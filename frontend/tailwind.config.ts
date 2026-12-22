import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#1a1a1a',
        panel: '#2a2a2a',
        accent: {
          DEFAULT: '#2563eb',
          hover: '#1d4ed8',
          fg: '#60a5fa',
        },
        ink: {
          primary: '#f3f4f6',
          secondary: '#cbd5e1',
          muted: '#a3a3a3',
        },
      },
      borderColor: {
        control: '#808080',
        focus: '#60a5fa',
      },
      ringColor: {
        focus: '#60a5fa',
      },
      outlineColor: {
        focus: '#60a5fa',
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
