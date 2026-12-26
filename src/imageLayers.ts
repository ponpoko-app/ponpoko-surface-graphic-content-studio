import { escapeHtml } from "@ponpoko-app/surface-sdk/ui";

export type ImageLayerSlot = "background" | "titleFrame" | "frame" | "watermark";
export type ImageLayerFit = "cover" | "contain";
export type ImageLayerPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";

export interface ImageLayerSpec {
  dataUrl: string;
  name?: string;
  opacity: number;
  scale: number;
  fit?: ImageLayerFit;
  position?: ImageLayerPosition;
}

export interface ImageLayers {
  background?: ImageLayerSpec | null;
  titleFrame?: ImageLayerSpec | null;
  frame?: ImageLayerSpec | null;
  watermark?: ImageLayerSpec | null;
}

export const IMAGE_LAYER_SLOTS: {
  slot: ImageLayerSlot;
  label: string;
  hint: string;
  defaultOpacity: number;
  defaultScale: number;
}[] = [
  { slot: "background", label: "รูปพื้นหลัง", hint: "วางเต็มการ์ดใต้ข้อความ", defaultOpacity: 0.9, defaultScale: 1 },
  { slot: "titleFrame", label: "กรอบหัวข้อ (Title Frame)", hint: "PNG วางหลังพาดหัว/คำคม", defaultOpacity: 1, defaultScale: 1 },
  { slot: "frame", label: "กรอบรูป (Frame Overlay)", hint: "PNG โปร่งใสวางทับขอบการ์ด", defaultOpacity: 1, defaultScale: 1 },
  { slot: "watermark", label: "ลายน้ำรูป / โลโก้", hint: "โลโก้หรือลายน้ำมุมการ์ด", defaultOpacity: 0.55, defaultScale: 0.8 },
];

const VALID_POSITIONS: ImageLayerPosition[] = ["top-left", "top-right", "bottom-left", "bottom-right", "center"];

export function normalizeImageLayerSpec(raw: unknown, fallbackOpacity = 1, fallbackScale = 1): ImageLayerSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const dataUrl = typeof r.dataUrl === "string" ? r.dataUrl.trim() : "";
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  const opacityRaw = Number(r.opacity);
  const scaleRaw = Number(r.scale);
  const fit: ImageLayerFit = r.fit === "contain" ? "contain" : "cover";
  const posRaw = typeof r.position === "string" ? r.position : "bottom-right";
  const position: ImageLayerPosition = VALID_POSITIONS.includes(posRaw as ImageLayerPosition)
    ? (posRaw as ImageLayerPosition)
    : "bottom-right";
  return {
    dataUrl,
    name: typeof r.name === "string" ? r.name.slice(0, 80) : undefined,
    opacity: Number.isFinite(opacityRaw) ? Math.min(1, Math.max(0.05, opacityRaw)) : fallbackOpacity,
    scale: Number.isFinite(scaleRaw) ? Math.min(2, Math.max(0.2, scaleRaw)) : fallbackScale,
    fit,
    position,
  };
}

export function normalizeImageLayers(raw: unknown): ImageLayers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  return {
    background: normalizeImageLayerSpec(r.background, 0.9, 1),
    titleFrame: normalizeImageLayerSpec(r.titleFrame, 1, 1),
    frame: normalizeImageLayerSpec(r.frame, 1, 1),
    watermark: normalizeImageLayerSpec(r.watermark, 0.55, 0.8),
  };
}

const imgCache = new Map<string, { img: HTMLImageElement; ready: boolean }>();

export function getCachedLayerImage(dataUrl: string, onReady?: () => void): HTMLImageElement | null {
  if (!dataUrl || typeof Image === "undefined") return null;
  const existing = imgCache.get(dataUrl);
  if (existing) return existing.ready ? existing.img : null;
  const img = new Image();
  const entry = { img, ready: false };
  imgCache.set(dataUrl, entry);
  img.onload = () => {
    entry.ready = true;
    onReady?.();
  };
  img.onerror = () => {
    imgCache.delete(dataUrl);
  };
  img.src = dataUrl;
  return img.complete && img.naturalWidth > 0 ? ((entry.ready = true), img) : null;
}

export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: ImageLayerFit = "cover",
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih || w <= 0 || h <= 0) return;
  const scale = fit === "contain" ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function paintBackgroundImage(
  ctx: CanvasRenderingContext2D,
  layer: ImageLayerSpec | null | undefined,
  width: number,
  height: number,
  onReady?: () => void,
): boolean {
  if (!layer?.dataUrl) return false;
  const img = getCachedLayerImage(layer.dataUrl, onReady);
  if (!img) return false;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, layer.opacity));
  drawImageCover(ctx, img, 0, 0, width, height, layer.fit ?? "cover");
  ctx.restore();
  return true;
}

export function paintTitleFrameImage(
  ctx: CanvasRenderingContext2D,
  layer: ImageLayerSpec | null | undefined,
  box: { x: number; y: number; w: number; h: number },
  onReady?: () => void,
): boolean {
  if (!layer?.dataUrl) return false;
  const img = getCachedLayerImage(layer.dataUrl, onReady);
  if (!img) return false;
  const s = Math.min(2, Math.max(0.2, layer.scale || 1));
  const dw = box.w * s;
  const dh = box.h * s;
  const dx = box.x + (box.w - dw) / 2;
  const dy = box.y + (box.h - dh) / 2;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, layer.opacity));
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
  return true;
}

export function paintFrameImage(
  ctx: CanvasRenderingContext2D,
  layer: ImageLayerSpec | null | undefined,
  width: number,
  height: number,
  onReady?: () => void,
): boolean {
  if (!layer?.dataUrl) return false;
  const img = getCachedLayerImage(layer.dataUrl, onReady);
  if (!img) return false;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, layer.opacity));
  ctx.drawImage(img, 0, 0, width, height);
  ctx.restore();
  return true;
}

export function paintWatermarkImage(
  ctx: CanvasRenderingContext2D,
  layer: ImageLayerSpec | null | undefined,
  width: number,
  height: number,
  margin: number,
  onReady?: () => void,
): boolean {
  if (!layer?.dataUrl) return false;
  const img = getCachedLayerImage(layer.dataUrl, onReady);
  if (!img) return false;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const baseMax = Math.min(width, height) * 0.18 * Math.min(2, Math.max(0.2, layer.scale || 0.8));
  const ratio = iw / ih;
  const dw = ratio >= 1 ? baseMax : baseMax * ratio;
  const dh = ratio >= 1 ? baseMax / ratio : baseMax;
  const pos = layer.position ?? "bottom-right";
  let x = margin;
  let y = margin;
  if (pos === "center") {
    x = (width - dw) / 2;
    y = (height - dh) / 2;
  } else {
    x = pos.endsWith("right") ? width - margin - dw : margin;
    y = pos.startsWith("bottom") ? height - margin - dh : margin;
  }
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, layer.opacity));
  ctx.drawImage(img, x, y, dw, dh);
  ctx.restore();
  return true;
}

export async function fileToOptimizedDataUrl(file: File, maxDim = 1400): Promise<{ dataUrl: string; name: string }> {
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("อ่านไฟล์รูปไม่สำเร็จ"));
    reader.readAsDataURL(file);
  });
  if (!raw.startsWith("data:image/")) throw new Error("เลือกไฟล์รูปภาพ (PNG, JPG, WebP)");
  if (file.type === "image/svg+xml" || raw.length <= 280_000) {
    return { dataUrl: raw, name: file.name };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error("โหลดรูปไม่สำเร็จ"));
      node.src = raw;
    });
    const largest = Math.max(img.naturalWidth, img.naturalHeight);
    if (!largest || largest <= maxDim) return { dataUrl: raw, name: file.name };
    const ratio = maxDim / largest;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { dataUrl: raw, name: file.name };
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const preserveAlpha = file.type === "image/png" || file.type === "image/webp";
    const out = canvas.toDataURL(preserveAlpha ? "image/png" : "image/jpeg", 0.88);
    return { dataUrl: out.length < raw.length ? out : raw, name: file.name };
  } catch {
    return { dataUrl: raw, name: file.name };
  }
}

export function renderImageLayersPanelHtml(layers: ImageLayers | undefined): string {
  const current = layers ?? {};
  return IMAGE_LAYER_SLOTS.map(({ slot, label, hint }) => {
    const item = current[slot];
    const has = Boolean(item?.dataUrl);
    const opacityPct = Math.round((item?.opacity ?? 1) * 100);
    const scalePct = Math.round((item?.scale ?? 1) * 100);
    return `<div class="pp-img-layer" data-img-layer="${slot}">
      <div class="pp-img-layer-head">
        <div>
          <strong class="pp-img-layer-title">${escapeHtml(label)}</strong>
          <div class="pp-img-layer-hint">${escapeHtml(has && item?.name ? item.name : hint)}</div>
        </div>
        <div class="pp-img-layer-actions">
          <button type="button" class="pp-button" data-img-pick="${slot}">${has ? "เปลี่ยน" : "เลือกรูป"}</button>
          ${has ? `<button type="button" class="pp-button" data-variant="ghost" data-img-clear="${slot}">ลบ</button>` : ""}
        </div>
      </div>
      ${has ? `<div class="pp-img-layer-body">
        <img class="pp-img-layer-thumb" src="${escapeHtml(item!.dataUrl)}" alt="${escapeHtml(label)}">
        <div class="pp-img-layer-controls">
          <label class="pp-img-ctrl"><span>ความโปร่งใส ${opacityPct}%</span><input type="range" min="5" max="100" value="${opacityPct}" data-img-opacity="${slot}"></label>
          ${slot === "background" ? `<label class="pp-img-ctrl"><span>การจัดวาง</span><select class="pp-input" data-img-fit="${slot}"><option value="cover" ${item?.fit !== "contain" ? "selected" : ""}>เต็มกรอบ (Cover)</option><option value="contain" ${item?.fit === "contain" ? "selected" : ""}>พอดีรูป (Contain)</option></select></label>` : ""}
          ${slot === "titleFrame" || slot === "watermark" ? `<label class="pp-img-ctrl"><span>ขนาด ${scalePct}%</span><input type="range" min="20" max="200" value="${scalePct}" data-img-scale="${slot}"></label>` : ""}
          ${slot === "watermark" ? `<label class="pp-img-ctrl"><span>ตำแหน่ง</span><select class="pp-input" data-img-pos="${slot}">
            <option value="bottom-right" ${item?.position === "bottom-right" ? "selected" : ""}>ล่างขวา</option>
            <option value="bottom-left" ${item?.position === "bottom-left" ? "selected" : ""}>ล่างซ้าย</option>
            <option value="top-right" ${item?.position === "top-right" ? "selected" : ""}>บนขวา</option>
            <option value="top-left" ${item?.position === "top-left" ? "selected" : ""}>บนซ้าย</option>
            <option value="center" ${item?.position === "center" ? "selected" : ""}>กึ่งกลาง</option>
          </select></label>` : ""}
        </div>
      </div>` : ""}
    </div>`;
  }).join("");
}

export function bindImageLayersPanel(
  container: HTMLElement,
  opts: {
    getLayers: () => ImageLayers;
    onChange: (next: ImageLayers, rerenderPanel: boolean) => void;
    onError?: (message: string) => void;
  },
): () => void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp,image/svg+xml,image/*";
  input.hidden = true;
  container.parentElement?.append(input);
  let activeSlot: ImageLayerSlot | null = null;

  const updateSlot = (slot: ImageLayerSlot, patch: Partial<ImageLayerSpec>, rerenderPanel: boolean) => {
    const prev = opts.getLayers();
    const cur = prev[slot];
    if (!cur) return;
    opts.onChange({ ...prev, [slot]: { ...cur, ...patch } }, rerenderPanel);
  };

  const onFile = async () => {
    const file = input.files?.[0];
    input.value = "";
    const slot = activeSlot;
    activeSlot = null;
    if (!file || !slot) return;
    try {
      const meta = IMAGE_LAYER_SLOTS.find(item => item.slot === slot)!;
      const loaded = await fileToOptimizedDataUrl(file);
      const prev = opts.getLayers();
      opts.onChange({
        ...prev,
        [slot]: {
          dataUrl: loaded.dataUrl,
          name: loaded.name,
          opacity: prev[slot]?.opacity ?? meta.defaultOpacity,
          scale: prev[slot]?.scale ?? meta.defaultScale,
          fit: prev[slot]?.fit ?? "cover",
          position: prev[slot]?.position ?? "bottom-right",
        },
      }, true);
    } catch (error) {
      opts.onError?.(error instanceof Error ? error.message : "ใส่รูปไม่สำเร็จ");
    }
  };

  const onClick = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const pickBtn = target?.closest<HTMLButtonElement>("[data-img-pick]");
    if (pickBtn) {
      activeSlot = pickBtn.dataset.imgPick as ImageLayerSlot;
      input.click();
      return;
    }
    const clearBtn = target?.closest<HTMLButtonElement>("[data-img-clear]");
    if (clearBtn) {
      const slot = clearBtn.dataset.imgClear as ImageLayerSlot;
      const prev = opts.getLayers();
      opts.onChange({ ...prev, [slot]: null }, true);
    }
  };

  const onInput = (event: Event) => {
    const target = event.target as HTMLInputElement | null;
    if (!target) return;
    if (target.dataset.imgOpacity) {
      const slot = target.dataset.imgOpacity as ImageLayerSlot;
      const pct = Number(target.value);
      const span = target.previousElementSibling;
      if (span) span.textContent = `ความโปร่งใส ${pct}%`;
      updateSlot(slot, { opacity: Math.min(1, Math.max(0.05, pct / 100)) }, false);
    } else if (target.dataset.imgScale) {
      const slot = target.dataset.imgScale as ImageLayerSlot;
      const pct = Number(target.value);
      const span = target.previousElementSibling;
      if (span) span.textContent = `ขนาด ${pct}%`;
      updateSlot(slot, { scale: Math.min(2, Math.max(0.2, pct / 100)) }, false);
    }
  };

  const onChange = (event: Event) => {
    const target = event.target as HTMLSelectElement | null;
    if (!target) return;
    if (target.dataset.imgFit) {
      updateSlot(target.dataset.imgFit as ImageLayerSlot, { fit: target.value === "contain" ? "contain" : "cover" }, false);
    } else if (target.dataset.imgPos) {
      updateSlot(target.dataset.imgPos as ImageLayerSlot, { position: target.value as ImageLayerPosition }, false);
    }
  };

  input.addEventListener("change", onFile);
  container.addEventListener("click", onClick);
  container.addEventListener("input", onInput);
  container.addEventListener("change", onChange);

  return () => {
    input.removeEventListener("change", onFile);
    container.removeEventListener("click", onClick);
    container.removeEventListener("input", onInput);
    container.removeEventListener("change", onChange);
    input.remove();
  };
}

export const IMAGE_LAYERS_CSS = `
.pp-img-layers { display: grid; gap: 8px; }
.pp-img-layer { border: 1px solid var(--pp-border); border-radius: var(--pp-radius-sm, 6px); padding: 8px; background: var(--pp-canvas); display: grid; gap: 6px; }
.pp-img-layer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pp-img-layer-title { font-size: 12px; font-weight: 600; color: var(--pp-text); display: block; }
.pp-img-layer-hint { font-size: 11px; color: var(--pp-muted); overflow: hidden; text-overflow: ellipsis; max-width: 140px; white-space: nowrap; }
.pp-img-layer-actions { display: flex; gap: 4px; flex-shrink: 0; }
.pp-img-layer-body { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 8px; align-items: start; }
.pp-img-layer-thumb { width: 44px; height: 44px; object-fit: cover; border-radius: 4px; border: 1px solid var(--pp-border); background: var(--pp-panel); }
.pp-img-layer-controls { display: grid; gap: 4px; }
.pp-img-ctrl { display: grid; gap: 2px; font-size: 11px; color: var(--pp-muted); }
.pp-img-ctrl input[type="range"] { width: 100%; }
`;
