/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        vs: {
          bg: "var(--vs-bg)",
          panel: "var(--vs-panel)",
          panelAlt: "var(--vs-panel-alt)",
          input: "var(--vs-input)",
          border: "var(--vs-border)",
          borderStrong: "var(--vs-border-strong)",
          accent: "var(--vs-accent)",
          accentHover: "var(--vs-accent-hover)",
          accentSoft: "var(--vs-accent-soft)",
          accentText: "var(--vs-accent-text)",
          text: "var(--vs-text)",
          textMuted: "var(--vs-text-muted)",
          textDim: "var(--vs-text-dim)",
          btn: "var(--vs-btn)",
          btnHover: "var(--vs-btn-hover)",
          danger: "var(--vs-danger)",
        },
      },
      fontFamily: {
        sans: ["Segoe UI", "Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["Cascadia Mono", "Consolas", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
