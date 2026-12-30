/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        cobalt: {
          DEFAULT: "#2B46F5",
          50: "#EEF1FF",
          100: "#DCE2FF",
          400: "#5C74FF",
          500: "#2B46F5",
          600: "#1F36D9",
          700: "#172AB3",
        },
        indigoDeep: "#030E50",
        navyCosmic: "#080D26",
        navyCard: "#0F1638",
        navyRaised: "#161F4D",
        skyGlow: "#60B5FF",
        goldSpark: "#F3C43A",
        creamVoa: "#FFF6E8",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 28px rgba(43, 70, 245, 0.35)",
        sky: "0 0 20px rgba(96, 181, 255, 0.28)",
        card: "0 12px 32px rgba(3, 14, 80, 0.14)",
      },
    },
  },
  plugins: [],
};
