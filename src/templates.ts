import { newId } from "./ids";
import type { FooterConfig, FrameConfig, FrameKind, GradientDirection, Template, WatermarkConfig, WatermarkPosition } from "./types";

export const FRAME_KINDS: { id: FrameKind; label: string }[] = [
  { id: "none", label: "ไม่มี" },
  { id: "hairline", label: "เส้นบาง" },
  { id: "double", label: "เส้นคู่" },
  { id: "rounded", label: "กรอบโค้งมน" },
  { id: "editorial", label: "กรอบมุม Editorial" },
  { id: "macos", label: "macOS window frame" },
];

export const WATERMARK_POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: "top-left", label: "มุมซ้ายบน" },
  { id: "top-right", label: "มุมขวาบน" },
  { id: "bottom-left", label: "มุมซ้ายล่าง" },
  { id: "bottom-right", label: "มุมขวาล่าง" },
  { id: "center-diagonal", label: "กลางเฉียง" },
];

export const GRADIENT_DIRECTIONS: { id: GradientDirection; label: string }[] = [
  { id: "vertical", label: "แนวตั้ง" },
  { id: "diagonal", label: "ทแยง" },
  { id: "horizontal", label: "แนวนอน" },
  { id: "radial", label: "วงกลม" },
];

export function frameLabel(kind: FrameKind): string {
  return FRAME_KINDS.find(frame => frame.id === kind)?.label ?? kind;
}

export function watermarkLabel(position: WatermarkPosition): string {
  return WATERMARK_POSITIONS.find(item => item.id === position)?.label ?? position;
}

export function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function blankWatermark(): WatermarkConfig {
  return { enabled: false, text: "@mybrand", position: "bottom-right", opacity: 0.45, size: 16 };
}

export function blankFooter(): FooterConfig {
  return { enabled: true, brand: "", contact: "", showPageNumbers: true, showDivider: true };
}

export function blankFrame(): FrameConfig {
  return { kind: "hairline", thickness: 2, padding: 32, shadow: false };
}

export function blankTemplate(): Template {
  return {
    id: newId(),
    name: "เทมเพลตของฉัน",
    watermark: blankWatermark(),
    footer: blankFooter(),
    frame: blankFrame(),
    createdAt: new Date().toISOString(),
  };
}

export function duplicateTemplate(template: Template, suffix = " (สำเนา)"): Template {
  return {
    ...template,
    id: newId(),
    name: `${template.name}${suffix}`,
    watermark: { ...template.watermark },
    footer: { ...template.footer },
    frame: { ...template.frame },
    createdAt: new Date().toISOString(),
  };
}

export function normalizeTemplate(raw: Partial<Template> | null | undefined): Template {
  const base = blankTemplate();
  const watermark = { ...base.watermark, ...(raw?.watermark ?? {}) };
  const footer = { ...base.footer, ...(raw?.footer ?? {}) };
  const frame = { ...base.frame, ...(raw?.frame ?? {}) };
  return {
    id: raw?.id || base.id,
    name: (raw?.name ?? base.name).trim() || base.name,
    watermark: {
      enabled: Boolean(watermark.enabled),
      text: watermark.text ?? base.watermark.text,
      position: watermark.position ?? base.watermark.position,
      opacity: clamp(watermark.opacity, 0.02, 1, base.watermark.opacity),
      size: Math.round(clamp(watermark.size, 8, 64, base.watermark.size)),
    },
    footer: {
      enabled: Boolean(footer.enabled),
      brand: footer.brand ?? "",
      contact: footer.contact ?? "",
      showPageNumbers: Boolean(footer.showPageNumbers),
      showDivider: Boolean(footer.showDivider),
    },
    frame: {
      kind: FRAME_KINDS.some(item => item.id === frame.kind) ? frame.kind : base.frame.kind,
      thickness: Math.round(clamp(frame.thickness, 1, 14, base.frame.thickness)),
      padding: Math.round(clamp(frame.padding, 8, 96, base.frame.padding)),
      shadow: Boolean(frame.shadow),
    },
    createdAt: raw?.createdAt || base.createdAt,
  };
}

export function describeTemplate(template: Template | null): string {
  if (!template) return "ไม่มีเทมเพลต";
  const parts: string[] = [];
  if (template.watermark.enabled && template.watermark.text.trim()) {
    parts.push(`ลายน้ำ ${template.watermark.text.trim()}`);
  }
  if (template.footer.enabled) parts.push("ฟุตเตอร์");
  if (template.frame.kind !== "none") parts.push(`กรอบ ${frameLabel(template.frame.kind)}`);
  return parts.length ? parts.join(" · ") : "เนื้อหาล้วน";
}
