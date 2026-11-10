import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#09090B", 900: "#09090B", 800: "#131316", 700: "#1C1C21", 600: "#2A2A31" },
        brass: { DEFAULT: "#FF7518", 300: "#FFAA70", 500: "#FF7518", 700: "#E9630C" },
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
