/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // S1 warm editorial base (chosen mix, 2026-12-20). 'moon' is reserved
      // for the M1-skinned detail rail accent.
      colors: {
        ink: {
          DEFAULT: '#17140f',
          deep: '#120f0a',
          soft: '#221e18',
        },
        cream: '#f3ead9',
        taupe: '#a89a83',
        brand: {
          DEFAULT: '#d9a441',
          hover: '#e5b657',
        },
        moon: '#7cc4ff',
      },
      fontFamily: {
        display: ['Fraunces', '"Noto Serif TC"', 'serif'],
        sans: ['"Noto Sans TC"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
}
