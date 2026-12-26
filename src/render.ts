import { activeSlides, parseTags, slideAt } from "./draftModel";
import { paintBackgroundImage, paintFrameImage, paintTitleFrameImage, paintWatermarkImage } from "./imageLayers";
import { gradientStops, hexToRgba, readableOn } from "./theme";
import type { Draft, Slide, Template, Theme } from "./types";

export interface RenderOptions {
  draft: Draft;
  theme: Theme;
  template: Template | null;
  slideIndex: number;
  slideTotal: number;
  scale: number;
  width: number;
  height: number;
  image?: CanvasImageSource | null;
  onImageReady?: () => void;
}

const FONT_STACK = '"Inter", "Noto Sans Thai", ui-sans-serif, system-ui, sans-serif';
const THAI_LINE = 1.68;

interface Line {
  text: string;
  width: number;
}

let segmenter: Intl.Segmenter | null | undefined;

function clusters(text: string): string[] {
  if (segmenter === undefined) {
    try {
      segmenter = new Intl.Segmenter("th", { granularity: "grapheme" });
    } catch {
      segmenter = null;
    }
  }
  if (segmenter) {
    const out: string[] = [];
    for (const part of segmenter.segment(text)) out.push(part.segment);
    return out;
  }
  return Array.from(text);
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let buffer = "";
  for (const cluster of clusters(text)) {
    if (cluster === " ") {
      if (buffer) tokens.push(buffer);
      buffer = "";
      tokens.push(" ");
      continue;
    }
    if (/[.,!?;:\-)\]]/.test(cluster) && buffer) {
      buffer += cluster;
      tokens.push(buffer);
      buffer = "";
      continue;
    }
    buffer += cluster;
  }
  if (buffer) tokens.push(buffer);
  return tokens;
}

export function wrapText(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): Line[] {
  const lines: Line[] = [];
  const paragraphs = String(text ?? "").split(/\r?\n/);
  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push({ text: "", width: 0 });
      continue;
    }
    let current = "";
    let currentWidth = 0;
    const flush = () => {
      lines.push({ text: current.trimEnd(), width: measure(current.trimEnd()) });
      current = "";
      currentWidth = 0;
    };
    for (const token of tokenize(trimmed)) {
      if (token === " ") {
        if (!current) continue;
        const candidate = current + " ";
        current = candidate;
        currentWidth = measure(candidate);
        continue;
      }
      const candidate = current + token;
      const width = measure(candidate);
      if (width <= maxWidth || !current.trim()) {
        if (width > maxWidth && !current.trim()) {
          let piece = "";
          for (const cluster of clusters(token)) {
            const next = piece + cluster;
            if (measure(next) > maxWidth && piece) {
              lines.push({ text: piece, width: measure(piece) });
              piece = cluster;
            } else {
              piece = next;
            }
          }
          current = piece;
          currentWidth = measure(piece);
          continue;
        }
        current = candidate;
        currentWidth = width;
      } else {
        flush();
        if (measure(token) > maxWidth) {
          let piece = "";
          for (const cluster of clusters(token)) {
            const next = piece + cluster;
            if (measure(next) > maxWidth && piece) {
              lines.push({ text: piece, width: measure(piece) });
              piece = cluster;
            } else {
              piece = next;
            }
          }
          current = piece;
          currentWidth = measure(piece);
        } else {
          current = token;
          currentWidth = measure(token);
        }
      }
    }
    if (current.trim()) flush();
    if (currentWidth === -1) flush();
  }
  return lines.length ? lines : [{ text: "", width: 0 }];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function paintBackground(ctx: CanvasRenderingContext2D, theme: Theme, width: number, height: number): void {
  const stops = gradientStops(theme);
  if (theme.gradientDir === "radial") {
    const radius = Math.hypot(width, height) / 2;
    const gradient = ctx.createRadialGradient(width / 2, height / 2, radius * 0.1, width / 2, height / 2, radius);
    gradient.addColorStop(0, stops.from);
    gradient.addColorStop(1, stops.to);
    ctx.fillStyle = gradient;
  } else {
    const coords: Record<string, [number, number, number, number]> = {
      vertical: [0, 0, 0, height],
      horizontal: [0, 0, width, 0],
      diagonal: [0, 0, width, height],
      radial: [0, 0, width, height],
    };
    const [x0, y0, x1, y1] = coords[theme.gradientDir] ?? coords.diagonal;
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, stops.from);
    gradient.addColorStop(1, stops.to);
    ctx.fillStyle = gradient;
  }
  ctx.fillRect(0, 0, width, height);
}

interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function paintFrame(
  ctx: CanvasRenderingContext2D,
  template: Template | null,
  theme: Theme,
  width: number,
  height: number,
): PanelRect {
  const frame = template?.frame;
  const kind = frame?.kind ?? "none";
  const thickness = Math.max(1, Math.round((frame?.thickness ?? 2) * (width / 1080)));
  const padding = Math.max(6, Math.round((frame?.padding ?? 32) * (width / 1080)));
  let inset = padding;

  if (kind === "hairline") {
    ctx.strokeStyle = hexToRgba(theme.accent, 0.9);
    ctx.lineWidth = thickness;
    ctx.strokeRect(padding, padding, width - padding * 2, height - padding * 2);
    inset = padding + thickness;
  } else if (kind === "double") {
    ctx.strokeStyle = hexToRgba(theme.accent, 0.9);
    ctx.lineWidth = Math.max(1, thickness * 0.6);
    ctx.strokeRect(padding, padding, width - padding * 2, height - padding * 2);
    const gap = padding + thickness * 3.2;
    ctx.strokeStyle = hexToRgba(theme.accent, 0.5);
    ctx.strokeRect(gap, gap, width - gap * 2, height - gap * 2);
    inset = gap + 1;
  } else if (kind === "rounded") {
    const radius = thickness * 4 + 18 * (width / 1080);
    ctx.strokeStyle = hexToRgba(theme.accent, 0.8);
    ctx.lineWidth = thickness;
    roundRect(ctx, padding, padding, width - padding * 2, height - padding * 2, radius);
    ctx.stroke();
    inset = padding + thickness;
  } else if (kind === "editorial") {
    const arm = Math.min(width, height) * 0.085;
    ctx.strokeStyle = hexToRgba(theme.accent, 0.85);
    ctx.lineWidth = thickness;
    const corners: [number, number, number, number][] = [
      [padding, padding, 1, 1],
      [width - padding, padding, -1, 1],
      [padding, height - padding, 1, -1],
      [width - padding, height - padding, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + arm * sx, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + arm * sy);
      ctx.stroke();
    }
    inset = padding + thickness * 2;
  } else if (kind === "macos") {
    const barHeight = Math.max(18, height * 0.062);
    ctx.fillStyle = hexToRgba(theme.card, 0.96);
    ctx.fillRect(0, 0, width, barHeight);
    ctx.fillStyle = theme.accent;
    const dot = barHeight * 0.16;
    const gap = barHeight * 0.44;
    const startX = barHeight * 0.42;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(startX + gap * i, barHeight / 2, dot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = hexToRgba(theme.muted, 0.4);
    ctx.fillRect(0, barHeight - 1, width, 1);
    ctx.strokeStyle = hexToRgba(theme.accent, 0.7);
    ctx.lineWidth = thickness;
    ctx.strokeRect(thickness / 2, thickness / 2, width - thickness, height - thickness);
    inset = Math.max(padding, barHeight * 0.5);
    return { x: inset, y: barHeight + inset * 0.6, width: width - inset * 2, height: height - barHeight - inset * 1.6 };
  }

  return { x: inset, y: inset, width: width - inset * 2, height: height - inset * 2 };
}

function drawIllustration(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  theme: Theme,
  panel: PanelRect,
  minSide: number,
): number {
  const natural = image as unknown as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const iw = Number(natural.naturalWidth ?? natural.width ?? 1) || 1;
  const ih = Number(natural.naturalHeight ?? natural.height ?? 1) || 1;
  const radius = minSide * 0.022;
  const landscape = panel.width / panel.height > 1.35;
  let box: PanelRect;
  if (landscape) {
    const boxWidth = panel.width * 0.44;
    box = { x: panel.x, y: panel.y, width: boxWidth, height: panel.height };
  } else {
    const boxHeight = panel.height * 0.42;
    box = { x: panel.x, y: panel.y, width: panel.width, height: boxHeight };
  }
  ctx.save();
  roundRect(ctx, box.x, box.y, box.width, box.height, radius);
  ctx.clip();
  const scale = Math.max(box.width / iw, box.height / ih);
  const drawWidth = iw * scale;
  const drawHeight = ih * scale;
  ctx.drawImage(image, box.x + (box.width - drawWidth) / 2, box.y + (box.height - drawHeight) / 2, drawWidth, drawHeight);
  ctx.restore();
  ctx.strokeStyle = hexToRgba(theme.accent, 0.22);
  ctx.lineWidth = Math.max(1, minSide * 0.002);
  roundRect(ctx, box.x, box.y, box.width, box.height, radius);
  ctx.stroke();
  return landscape ? box.x + box.width : box.y + box.height;
}

function paintTags(
  ctx: CanvasRenderingContext2D,
  tags: string[],
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  theme: Theme,
): number {
  if (!tags.length) return y;
  const padX = fontSize * 0.62;
  const chipH = fontSize * 1.86;
  const gap = fontSize * 0.46;
  let cursorX = x;
  let cursorY = y;
  const foreground = readableOn(theme.accent);
  ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
  ctx.textBaseline = "middle";
  for (const tag of tags.slice(0, 4)) {
    const label = `#${tag}`;
    const textWidth = ctx.measureText(label).width;
    const chipW = textWidth + padX * 2;
    if (cursorX + chipW > x + maxWidth && cursorX > x) {
      cursorX = x;
      cursorY += chipH + gap;
    }
    ctx.fillStyle = hexToRgba(theme.accent, 0.92);
    roundRect(ctx, cursorX, cursorY, chipW, chipH, chipH / 2);
    ctx.fill();
    ctx.fillStyle = foreground;
    ctx.fillText(label, cursorX + padX, cursorY + chipH / 2 + fontSize * 0.04);
    cursorX += chipW + gap;
  }
  ctx.textBaseline = "alphabetic";
  return cursorY + chipH;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  startSize: number,
  minSize: number,
  maxWidth: number,
  maxLines: number,
): { size: number; lines: Line[] } {
  let size = startSize;
  let lines: Line[] = [];
  for (let guard = 0; guard < 14; guard += 1) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    lines = wrapText(value => ctx.measureText(value).width, text, maxWidth);
    if (lines.length <= maxLines || size <= minSize) break;
    size = Math.max(minSize, Math.round(size * 0.92));
  }
  return { size, lines };
}

export function drawCard(ctx: CanvasRenderingContext2D, options: RenderOptions): void {
  const { draft, theme, template, width, height, slideIndex, slideTotal } = options;
  const slide: Slide = slideAt(draft, slideIndex);
  const minSide = Math.min(width, height);
  const unit = minSide / 1080;

  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  paintBackground(ctx, theme, width, height);
  paintBackgroundImage(ctx, draft.imageLayers?.background, width, height, options.onImageReady);

  const panel = paintFrame(ctx, template, theme, width, height);
  const cardRadius = minSide * 0.038;

  if (template?.frame.shadow) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = minSide * 0.045;
    ctx.shadowOffsetY = minSide * 0.014;
    ctx.fillStyle = theme.card;
    roundRect(ctx, panel.x, panel.y, panel.width, panel.height, cardRadius);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = theme.card;
    roundRect(ctx, panel.x, panel.y, panel.width, panel.height, cardRadius);
    ctx.fill();
  }

  const padding = Math.max(24 * unit, minSide * 0.055);
  paintTitleFrameImage(
    ctx,
    draft.imageLayers?.titleFrame,
    { x: panel.x + padding * 0.5, y: panel.y + padding * 0.5, w: panel.width - padding, h: panel.height - padding },
    options.onImageReady,
  );
  const innerX = panel.x + padding;
  const innerWidth = panel.width - padding * 2;
  let cursorY = panel.y + padding;
  const landscape = panel.width / panel.height > 1.35;

  if (options.image) {
    const consumed = drawIllustration(ctx, options.image, theme, panel, minSide);
    cursorY = consumed + padding * (landscape ? 0.5 : 0.7);
  } else {
    ctx.fillStyle = hexToRgba(theme.accent, 0.16);
    ctx.fillRect(innerX, cursorY, Math.max(56 * unit, innerWidth * (landscape ? 0.1 : 0.16)), Math.max(4, 6 * unit));
    cursorY += Math.max(16 * unit, 26 * unit);
  }

  const tags = slideIndex === 0 || draft.mode === "single" ? parseTags((draft.tags ?? []).join(",")) : [];
  if (tags.length) {
    const renderedTagsEnd = paintTags(ctx, tags, innerX, cursorY, innerWidth, Math.max(14, 24 * unit), theme);
    cursorY = renderedTagsEnd + Math.max(14 * unit, 22 * unit);
  }

  const footerEnabled = Boolean(template?.footer.enabled);
  const footerItems = [template?.footer.brand?.trim() ?? "", template?.footer.contact?.trim() ?? ""].filter(Boolean);
  const footerBand = footerEnabled ? Math.max(52 * unit, minSide * 0.055) : 0;
  const footerTop = panel.y + panel.height - padding - footerBand;
  const availableHeight = footerTop - cursorY - (footerEnabled ? padding * 0.4 : 0);

  const titleStart = Math.min(Math.round(innerWidth * (landscape ? 0.088 : 0.092)), Math.round(minSide * 0.104));
  const titleMaxLines = landscape ? 3 : 5;
  const fittedTitle = fitText(ctx, slide.title || "หัวข้อการ์ด", 800, titleStart, Math.round(titleStart * 0.58), innerWidth, titleMaxLines);
  const titleLineHeight = fittedTitle.size * THAI_LINE;
  ctx.fillStyle = theme.text;
  ctx.font = `800 ${fittedTitle.size}px ${FONT_STACK}`;
  ctx.textBaseline = "alphabetic";
  let drawn = cursorY + fittedTitle.size;
  for (const line of fittedTitle.lines) {
    ctx.fillText(line.text, innerX, drawn);
    drawn += titleLineHeight;
  }
  cursorY = drawn - titleLineHeight + fittedTitle.size * 0.45;

  const subtitleText = slide.subtitle.trim();
  if (subtitleText) {
    const subtitleStart = Math.max(18, Math.round(fittedTitle.size * 0.44));
    const remaining = Math.max(subtitleStart * THAI_LINE * 1.4, footerTop - cursorY - padding * 0.4);
    const subtitleMaxLines = Math.max(1, Math.min(6, Math.floor(remaining / (subtitleStart * THAI_LINE))));
    const fittedSubtitle = fitText(ctx, subtitleText, 500, subtitleStart, Math.round(subtitleStart * 0.72), innerWidth, subtitleMaxLines);
    ctx.fillStyle = theme.muted;
    ctx.font = `500 ${fittedSubtitle.size}px ${FONT_STACK}`;
    let subY = cursorY + fittedSubtitle.size * 1.35;
    for (const line of fittedSubtitle.lines) {
      if (subY > footerTop) break;
      ctx.fillText(line.text, innerX, subY);
      subY += fittedSubtitle.size * THAI_LINE;
    }
    cursorY = subY;
  }

  if (footerEnabled) {
    const footerSize = Math.max(13, Math.round(21 * unit));
    ctx.font = `600 ${footerSize}px ${FONT_STACK}`;
    ctx.textBaseline = "middle";
    const rowY = panel.y + panel.height - padding - footerSize * 0.95;
    if (template?.footer.showDivider) {
      ctx.fillStyle = hexToRgba(theme.muted, 0.34);
      ctx.fillRect(innerX, footerTop - 6 * unit, innerWidth, Math.max(1, 2 * unit));
    }
    ctx.fillStyle = theme.muted;
    const brand = template?.footer.brand?.trim() ?? "";
    const contact = template?.footer.contact?.trim() ?? "";
    let pageLabel = "";
    if (template?.footer.showPageNumbers && slideTotal > 1) {
      pageLabel = `${slideIndex + 1}/${slideTotal}`;
    }
    if (pageLabel) {
      ctx.textAlign = "right";
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${footerSize}px ${FONT_STACK}`;
      ctx.fillText(pageLabel, innerX + innerWidth, rowY);
      ctx.textAlign = "left";
      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${footerSize}px ${FONT_STACK}`;
    }
    const reserved = pageLabel ? ctx.measureText(pageLabel).width + footerSize * 1.2 : 0;
    const leftText = [brand, contact].filter(Boolean).join("  ·  ");
    if (leftText) {
      let label = leftText;
      const maxWidth = innerWidth - reserved;
      while (ctx.measureText(label).width > maxWidth && label.length > 4) {
        label = `${label.slice(0, Math.max(4, label.length - 3))}…`;
      }
      ctx.fillText(label, innerX, rowY);
    }
    ctx.textBaseline = "alphabetic";
  }

  if (template?.watermark.enabled && template.watermark.text.trim()) {
    const watermark = template.watermark;
    const size = Math.max(12, Math.round(watermark.size * 1.3 * unit * 1.6));
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0.02, watermark.opacity));
    ctx.fillStyle = theme.text;
    ctx.font = `700 ${size}px ${FONT_STACK}`;
    ctx.textBaseline = "middle";
    const text = watermark.text.trim();
    const gap = padding * 0.9;
    if (watermark.position === "center-diagonal") {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-Math.PI / 6);
      ctx.textAlign = "center";
      ctx.fillText(text, 0, 0);
    } else {
      const right = watermark.position.endsWith("right");
      const bottom = watermark.position.startsWith("bottom");
      ctx.textAlign = right ? "right" : "left";
      ctx.fillText(text, right ? width - gap : gap, bottom ? height - gap : gap);
    }
    ctx.restore();
  }

  paintFrameImage(ctx, draft.imageLayers?.frame, width, height, options.onImageReady);
  paintWatermarkImage(
    ctx,
    draft.imageLayers?.watermark,
    width,
    height,
    Math.max(24 * unit, padding * 0.9),
    options.onImageReady,
  );

  ctx.restore();
}

export function renderCardToCanvas(
  canvas: HTMLCanvasElement,
  options: RenderOptions,
  image?: CanvasImageSource | null,
): void {
  const scale = Math.max(0.1, options.scale);
  const pixelWidth = Math.round(options.width * scale);
  const pixelHeight = Math.round(options.height * scale);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable.");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pixelWidth, pixelHeight);
  ctx.save();
  ctx.scale(scale, scale);
  drawCard(ctx, { ...options, scale, image: image ?? options.image ?? null });
  ctx.restore();
}

export function loadImageForCanvas(dataUrl: string): Promise<HTMLImageElement | null> {
  if (!dataUrl) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = dataUrl;
  });
}

export function presentSlides(draft: Draft): Slide[] {
  return activeSlides(draft);
}
