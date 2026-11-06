import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#09090B", 900: "#09090B", 800: "#131316", 700: "#1C1C21", 600: "#2A2A31" },
        brass: { DEFAULT: "#D9A441", 300: "#E8C27A", 500: "#D9A441", 700: "#A87A22" },
        bone: "#F5F3EE",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
