import type { Config } from 'tailwindcss';

export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        plantation: {
          50: '#f0f7f3',
          100: '#dcf0e4',
          200: '#bbe1cc',
          300: '#8eccad',
          400: '#5bb18a',
          500: '#38956e',
          600: '#287856',
          700: '#1f5f45',
          800: '#1a4c38',
          900: '#163f2f',
          950: '#092318',
        },
        forest: {
          50: '#f2f8f4',
          100: '#e1efe6',
          200: '#c5e0d0',
          300: '#9bc9b1',
          400: '#6cae8d',
          500: '#46916e',
          600: '#347456',
          700: '#2a5c46',
          800: '#234a39',
          900: '#1c3d30',
          950: '#0c221a',
        },
        palm: {
          dark: '#081c13',
          deep: '#0d281a',
          surface: '#123524',
          border: '#1a4430',
          gold: '#d97706',
          goldlight: '#fbbf24',
        }
      },
    },
  },
  plugins: [],
} satisfies Config;
