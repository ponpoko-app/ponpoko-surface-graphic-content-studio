import { newId } from "./ids";
import type { AspectId, AspectSpec, Theme } from "./types";

export const ASPECTS: AspectSpec[] = [
  { id: "1:1", label: "1:1", hint: "Square · IG/FB", width: 1080, height: 1080 },
  { id: "4:5", label: "4:5", hint: "Portrait · IG/FB", width: 1080, height: 1350 },
  { id: "16:9", label: "16:9", hint: "Landscape · X/YouTube", width: 1920, height: 1080 },
  { id: "9:16", label: "9:16", hint: "Vertical · TikTok/Reels", width: 1080, height: 1920 },
];

export function aspectOf(id: string): AspectSpec {
  return ASPECTS.find(aspect => aspect.id === id) ?? ASPECTS[1];
}

export function isAspectId(value: unknown): value is AspectId {
  return typeof value === "string" && ASPECTS.some(aspect => aspect.id === value);
}

export const PRESET_THEMES: Theme[] = [
  {
    id: "preset-daylight",
    name: "Daylight",
    isPreset: true,
    bg: "#fdfaf1",
    card: "#ffffff",
    text: "#17140d",
    muted: "#6a6252",
    accent: "#1d6b4f",
    gradientDir: "diagonal",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "preset-midnight",
    name: "Midnight",
    isPreset: true,
    bg: "#101219",
    card: "#1a1d28",
    text: "#f2f4fb",
    muted: "#a6adc4",
    accent: "#6ea8ff",
    gradientDir: "vertical",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "preset-soft-paper",
    name: "Soft Paper",
    isPreset: true,
    bg: "#f4efe6",
    card: "#fbf7ee",
    text: "#2b2620",
    muted: "#7a6f60",
    accent: "#a9623a",
    gradientDir: "vertical",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "preset-ocean",
    name: "Ocean",
    isPreset: true,
    bg: "#e3f1f7",
    card: "#ffffff",
    text: "#0a2430",
    muted: "#4a6a7a",
    accent: "#0b6f92",
    gradientDir: "diagonal",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "preset-sunset",
    name: "Sunset",
    isPreset: true,
    bg: "#fdefe3",
    card: "#fff8f2",
    text: "#3a1d14",
    muted: "#84584a",
    accent: "#bd4a16",
    gradientDir: "horizontal",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

export function allThemes(custom: Theme[]): Theme[] {
  return [...PRESET_THEMES, ...custom];
}

export function findTheme(id: string, custom: Theme[]): Theme {
  return allThemes(custom).find(theme => theme.id === id) ?? PRESET_THEMES[0];
}

export function blankTheme(): Theme {
  return {
    id: newId(),
    name: "ธีมของฉัน",
    isPreset: false,
    bg: "#f5f1e8",
    card: "#ffffff",
    text: "#1b1b1b",
    muted: "#6b6b6b",
    accent: "#2f6f4f",
    gradientDir: "diagonal",
    createdAt: new Date().toISOString(),
  };
}

export function duplicateTheme(theme: Theme, suffix = " (สำเนา)"): Theme {
  return {
    ...theme,
    id: newId(),
    name: `${theme.name}${suffix}`,
    isPreset: false,
    createdAt: new Date().toISOString(),
  };
}

export function cloneAsCustom(theme: Theme): Theme {
  return {
    ...theme,
    id: newId(),
    name: theme.isPreset ? `${theme.name} ของฉัน` : `${theme.name} (สำเนา)`,
    isPreset: false,
    createdAt: new Date().toISOString(),
  };
}

export function normalizeHex(value: string, fallback = "#000000"): string {
  const raw = String(value ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    const [, r, g, b] = raw.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function channels(hex: string): [number, number, number] {
  const value = normalizeHex(hex);
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ];
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  const a = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function mixHex(from: string, to: string, weight: number): string {
  const w = Math.min(1, Math.max(0, weight));
  const a = channels(from);
  const b = channels(to);
  const parts = a.map((channel, index) => Math.round(channel + (b[index] - channel) * w));
  return `#${parts.map(part => part.toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(channel => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableOn(background: string): string {
  return contrastRatio("#ffffff", background) >= contrastRatio("#111111", background) ? "#ffffff" : "#111111";
}

export const GRADIENT_ANGLES: Record<Theme["gradientDir"], number> = {
  vertical: 90,
  diagonal: 135,
  horizontal: 0,
  radial: 0,
};

export interface GradientStops {
  from: string;
  to: string;
}

export function gradientStops(theme: Theme): GradientStops {
  return {
    from: theme.bg,
    to: mixHex(theme.bg, theme.accent, 0.34),
  };
}
