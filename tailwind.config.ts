import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-outfit)", "Outfit", "system-ui", "sans-serif"],
      },
      colors: {
        ledger: {
          bg: "#EFEBE1",
          surface: "#FBF8F1",
          elevated: "#E8E2D6",
          border: "#DCD4C5",
          borderLight: "#E8E1D3",
          ink: "#161B18",
          secondary: "#5C5950",
          muted: "#8C887C",
          teal: "#1D4ED8",
          tealDark: "#1E3A8A",
          tealLight: "#EFF6FF",
          green: "#2E7D52",
          greenDark: "#1B5E20",
          greenLight: "#E8F5E9",
          terracotta: "#BA482C",
          terracottaLight: "#FDF1ED",
          gold: "#A67727",
          goldLight: "#FDF8EC",
          dock: "#141A17",
        },
      },
      borderRadius: {
        card: "1.25rem",
      },
      boxShadow: {
        card: "0 2px 10px rgba(22, 27, 24, 0.04)",
        dock: "0 10px 30px rgba(15, 23, 42, 0.25)",
      },
    },
  },
  plugins: [],
};

export default config;

