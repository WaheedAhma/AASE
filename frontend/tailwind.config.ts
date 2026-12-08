import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0c0b09",
          900: "#141210",
          800: "#1c1915",
          700: "#2a251f",
        },
        paper: "#eef4fb",
        brass: {
          400: "#d4b483",
          500: "#c4a574",
          600: "#a68554",
        },
        sage: "#7d9b76",
        clay: "#c17b5a",
        neon: {
          cyan: "#56d6e8",
          violet: "#a78bfa",
          amber: "#fb923c",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        serif: ["var(--font-fraunces)", "Georgia", "serif"],
        sans: ["var(--font-outfit)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        panel: "0 24px 80px -32px rgba(0,0,0,0.55)",
      },
    },
  },
  plugins: [],
};

export default config;
