import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./hooks/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Krikbuzz Live original palette: night-navy surfaces, electric live green, pitch-amber accents.
        night: {
          950: "#060d1a",
          900: "#0a1426",
          800: "#0f1d33",
          700: "#16283f",
          600: "#1f3554",
        },
        live: { DEFAULT: "#22e07a", dim: "#15965a" },
        pitch: { DEFAULT: "#ffb020", dim: "#b57a0b" },
        boundary: "#38bdf8",
        six: "#c084fc",
        wicket: "#ff4d5e",
        paper: "#f4f6fa",
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.04) inset, 0 8px 24px -12px rgba(0,0,0,0.6)",
      },
    },
  },
  plugins: [],
};

export default config;
