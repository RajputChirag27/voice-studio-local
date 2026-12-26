export interface ColorPalette {
  id: string;
  name: string;
  primary: string;
  primaryHover: string;
  primaryLight: string;
  secondary: string;
  darkBg: string;
  darkPanel: string;
  darkPanelAlt: string;
  darkInput: string;
  darkBorder: string;
  darkSoft: string;
}

export const COLOR_PALETTES: ColorPalette[] = [
  {
    id: "teal-slate",
    name: "Teal Slate",
    primary: "#2DD4BF",
    primaryHover: "#5EEAD4",
    primaryLight: "#0D9488",
    secondary: "#0EA5E9",
    darkBg: "#0D1B22",
    darkPanel: "#11222B",
    darkPanelAlt: "#0F1F27",
    darkInput: "#0A161C",
    darkBorder: "#203B48",
    darkSoft: "#143D41",
  },
  {
    id: "ocean-indigo",
    name: "Ocean Indigo",
    primary: "#60A5FA",
    primaryHover: "#93C5FD",
    primaryLight: "#2563EB",
    secondary: "#A78BFA",
    darkBg: "#0B1220",
    darkPanel: "#111B30",
    darkPanelAlt: "#0E1728",
    darkInput: "#080F1B",
    darkBorder: "#1E3054",
    darkSoft: "#182D54",
  },
  {
    id: "emerald-forest",
    name: "Emerald Forest",
    primary: "#34D399",
    primaryHover: "#6EE7B7",
    primaryLight: "#059669",
    secondary: "#2DD4BF",
    darkBg: "#0A1914",
    darkPanel: "#10251D",
    darkPanelAlt: "#0D2019",
    darkInput: "#07130E",
    darkBorder: "#1B3F31",
    darkSoft: "#133C2C",
  },
  {
    id: "amber-carbon",
    name: "Amber Carbon",
    primary: "#F59E0B",
    primaryHover: "#FBBF24",
    primaryLight: "#B45309",
    secondary: "#FB7185",
    darkBg: "#141210",
    darkPanel: "#1E1A16",
    darkPanelAlt: "#191613",
    darkInput: "#0F0D0B",
    darkBorder: "#3A3127",
    darkSoft: "#3E2D14",
  },
  {
    id: "crimson-studio",
    name: "Crimson Studio",
    primary: "#FB7185",
    primaryHover: "#FDA4AF",
    primaryLight: "#BE123C",
    secondary: "#F59E0B",
    darkBg: "#160E12",
    darkPanel: "#22151B",
    darkPanelAlt: "#1D1217",
    darkInput: "#110A0E",
    darkBorder: "#402330",
    darkSoft: "#421B29",
  },
  {
    id: "monochrome-pro",
    name: "Monochrome Pro",
    primary: "#94A3B8",
    primaryHover: "#CBD5E1",
    primaryLight: "#334155",
    secondary: "#38BDF8",
    darkBg: "#101214",
    darkPanel: "#181C20",
    darkPanelAlt: "#14181C",
    darkInput: "#0C0E10",
    darkBorder: "#2D333B",
    darkSoft: "#252C35",
  },
];

export const PRIMARY_FONTS = [
  { id: "Segoe UI", label: "Segoe UI (Windows Default)", css: '"Segoe UI", system-ui, sans-serif' },
  { id: "Inter", label: "Inter / Clean Sans", css: '"Inter", "Segoe UI", system-ui, sans-serif' },
  { id: "Georgia", label: "Georgia (Serif / Editorial)", css: 'Georgia, "Times New Roman", serif' },
  { id: "Trebuchet MS", label: "Trebuchet MS", css: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: "Verdana", label: "Verdana (Wide Readable)", css: 'Verdana, "Segoe UI", sans-serif' },
  { id: "Arial", label: "Arial", css: 'Arial, Helvetica, sans-serif' },
];

export const SECONDARY_FONTS = [
  { id: "Cascadia Mono", label: "Cascadia Mono", css: '"Cascadia Mono", Consolas, ui-monospace, monospace' },
  { id: "Consolas", label: "Consolas", css: 'Consolas, "Cascadia Mono", monospace' },
  { id: "Lucida Console", label: "Lucida Console", css: '"Lucida Console", Consolas, monospace' },
  { id: "Courier New", label: "Courier New", css: '"Courier New", Courier, monospace' },
  { id: "Segoe UI", label: "Segoe UI (Sans)", css: '"Segoe UI", system-ui, sans-serif' },
];

export const TEXT_SIZES = [
  { value: 12, label: "Small (12px)" },
  { value: 13, label: "Default (13px)" },
  { value: 14, label: "Medium (14px)" },
  { value: 15, label: "Large (15px)" },
];

export interface AppearanceConfig {
  paletteId: string;
  primaryColor: string;
  secondaryColor: string;
  primaryFont: string;
  secondaryFont: string;
  textSize: number;
}

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  paletteId: "teal-slate",
  primaryColor: "#2DD4BF",
  secondaryColor: "#0EA5E9",
  primaryFont: "Segoe UI",
  secondaryFont: "Cascadia Mono",
  textSize: 13,
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [45, 212, 191];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function applyAppearance(
  theme: "dark" | "light",
  cfg: AppearanceConfig
): void {
  const root = document.documentElement;
  const palette =
    COLOR_PALETTES.find((p) => p.id === cfg.paletteId) ?? COLOR_PALETTES[0];
  const pFont =
    PRIMARY_FONTS.find((f) => f.id === cfg.primaryFont) ?? PRIMARY_FONTS[0];
  const sFont =
    SECONDARY_FONTS.find((f) => f.id === cfg.secondaryFont) ?? SECONDARY_FONTS[0];

  const activePrimary =
    theme === "light" && cfg.primaryColor.toUpperCase() === palette.primary.toUpperCase()
      ? palette.primaryLight
      : cfg.primaryColor;

  const [r, g, b] = hexToRgb(activePrimary);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  root.style.setProperty("--vs-accent", activePrimary);
  root.style.setProperty("--vs-accent-hover", cfg.primaryColor);
  root.style.setProperty("--vs-secondary", cfg.secondaryColor);
  root.style.setProperty(
    "--vs-accent-text",
    lum > 0.62 ? "#06181c" : "#ffffff"
  );
  root.style.setProperty(
    "--vs-selection-bg",
    activePrimary
  );
  root.style.setProperty(
    "--vs-selection-fg",
    theme === "light" ? "#ffffff" : lum > 0.65 ? "#06181c" : "#ffffff"
  );
  root.style.setProperty("--vs-font-primary", pFont.css);
  root.style.setProperty("--vs-font-secondary", sFont.css);
  root.style.setProperty("--vs-font-size", `${cfg.textSize}px`);

  if (theme === "dark") {
    root.style.setProperty("--vs-bg", palette.darkBg);
    root.style.setProperty("--vs-panel", palette.darkPanel);
    root.style.setProperty("--vs-panel-alt", palette.darkPanelAlt);
    root.style.setProperty("--vs-input", palette.darkInput);
    root.style.setProperty("--vs-border", palette.darkBorder);
    root.style.setProperty("--vs-accent-soft", palette.darkSoft);
  } else {
    root.style.setProperty("--vs-bg", "#eef3f6");
    root.style.setProperty("--vs-panel", "#ffffff");
    root.style.setProperty("--vs-panel-alt", "#f6f9fb");
    root.style.setProperty("--vs-input", "#f8fbfd");
    root.style.setProperty("--vs-border", "#c8d6de");
    root.style.setProperty(
      "--vs-accent-soft",
      `rgba(${r}, ${g}, ${b}, 0.16)`
    );
  }
}
