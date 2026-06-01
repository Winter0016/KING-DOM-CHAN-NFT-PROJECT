/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        wood: '#2c241b',
        parchment: '#e2d6b5',
        gold: '#c29b46',
        leather: '#3b2f2f',
        crimson: '#8b2f2f',
        forest: '#4a5d23',
        steel: '#3a4f66',
        royal: '#5e3a66',
      },
      fontFamily: {
        serif: ['"IM Fell English"', 'Cinzel', 'serif'],
        sans: ['Inter', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
