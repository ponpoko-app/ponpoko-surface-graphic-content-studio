import { newId } from "./ids";
import { normalizeImageLayers } from "./imageLayers";
import { isAspectId } from "./theme";
import type { Draft, Mode, Slide } from "./types";

export function newSlide(title = "", subtitle = ""): Slide {
  return { id: newId(), title, subtitle };
}

export function blankDraft(): Draft {
  return {
    id: newId(),
    title: "",
    subtitle: "",
    tags: [],
    caption: "",
    mode: "single",
    aspect: "4:5",
    themeId: "preset-daylight",
    templateId: "",
    imageDataUrl: "",
    slides: [newSlide()],
    updatedAt: new Date().toISOString(),
  };
}

export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of String(text ?? "").split(/[,，、]/)) {
    const tag = part.trim().replace(/^#+/, "");
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= 8) break;
  }
  return result;
}

export function formatTags(tags: string[] | undefined): string {
  return (tags ?? []).join(", ");
}

export function normalizeDraft(raw: Partial<Draft> | null | undefined, fallback?: Draft): Draft {
  const base = fallback ?? blankDraft();
  const slides = Array.isArray(raw?.slides) && raw.slides.length
    ? raw.slides.map(slide => ({
        id: slide?.id || newId(),
        title: typeof slide?.title === "string" ? slide.title : "",
        subtitle: typeof slide?.subtitle === "string" ? slide.subtitle : "",
      }))
    : base.slides.length
      ? base.slides
      : [newSlide()];
  const mode: Mode = raw?.mode === "carousel" ? "carousel" : "single";
  return {
    id: raw?.id || base.id,
    title: typeof raw?.title === "string" ? raw.title : base.title,
    subtitle: typeof raw?.subtitle === "string" ? raw.subtitle : base.subtitle,
    tags: Array.isArray(raw?.tags) ? parseTags(raw.tags.join(",")) : base.tags,
    caption: typeof raw?.caption === "string" ? raw.caption : base.caption,
    mode,
    aspect: isAspectId(raw?.aspect) ? raw.aspect : base.aspect,
    themeId: raw?.themeId || base.themeId,
    templateId: typeof raw?.templateId === "string" ? raw.templateId : base.templateId,
    imageDataUrl: typeof raw?.imageDataUrl === "string" ? raw.imageDataUrl : base.imageDataUrl,
    imageLayers: normalizeImageLayers(raw?.imageLayers ?? base.imageLayers),
    slides,
    updatedAt: raw?.updatedAt || base.updatedAt,
  };
}

export function duplicateDraftModel(draft: Draft): Draft {
  return {
    ...draft,
    id: newId(),
    title: `${draft.title || "การ์ด"} (สำเนา)`,
    tags: [...draft.tags],
    slides: draft.slides.map(slide => ({ ...slide, id: newId() })),
    updatedAt: new Date().toISOString(),
  };
}

export function slideCount(draft: Draft): number {
  return draft.mode === "carousel" ? Math.max(1, draft.slides.length) : 1;
}

export function activeSlides(draft: Draft): Slide[] {
  if (draft.mode === "single") return draft.slides.length ? [draft.slides[0]] : [newSlide()];
  return draft.slides.length ? draft.slides : [newSlide()];
}

export function slideAt(draft: Draft, index: number): Slide {
  const slides = activeSlides(draft);
  const safe = Math.min(slides.length - 1, Math.max(0, index));
  return slides[safe];
}

export function addSlide(draft: Draft): Draft {
  const next = newSlide(`หัวข้อสไลด์ที่ ${draft.slides.length + 1}`, "");
  return { ...draft, slides: [...draft.slides, next] };
}

export function removeSlide(draft: Draft, slideId: string): Draft {
  if (draft.slides.length <= 1) return draft;
  const slides = draft.slides.filter(slide => slide.id !== slideId);
  return { ...draft, slides: slides.length ? slides : draft.slides };
}

export function moveSlide(draft: Draft, slideId: string, direction: -1 | 1): Draft {
  const index = draft.slides.findIndex(slide => slide.id === slideId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= draft.slides.length) return draft;
  const slides = [...draft.slides];
  const [moved] = slides.splice(index, 1);
  slides.splice(target, 0, moved);
  return { ...draft, slides };
}

export function updateSlide(draft: Draft, slideId: string, patch: Partial<Slide>): Draft {
  return {
    ...draft,
    slides: draft.slides.map(slide => (slide.id === slideId ? { ...slide, ...patch } : slide)),
  };
}

export function syncPrimarySlide(draft: Draft): Draft {
  const first = draft.slides[0];
  if (!first) return draft;
  return { ...draft, title: first.title, subtitle: first.subtitle };
}

export interface DraftFilter {
  query: string;
  themeId: string;
  templateId: string;
  aspect: string;
}

export function filterDrafts(drafts: Draft[], filter: DraftFilter): Draft[] {
  const query = filter.query.trim().toLowerCase();
  return drafts.filter(draft => {
    if (filter.aspect && filter.aspect !== "all" && draft.aspect !== filter.aspect) return false;
    if (filter.themeId && filter.themeId !== "all" && draft.themeId !== filter.themeId) return false;
    if (filter.templateId && filter.templateId !== "all") {
      if (filter.templateId === "none") {
        if (draft.templateId) return false;
      } else if (draft.templateId !== filter.templateId) {
        return false;
      }
    }
    if (!query) return true;
    const haystack = [
      draft.title,
      draft.subtitle,
      draft.caption,
      draft.tags.join(" "),
      ...draft.slides.map(slide => `${slide.title} ${slide.subtitle}`),
    ]
      .join("\n")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export interface DraftStats {
  total: number;
  carousels: number;
  singles: number;
  slides: number;
}

export function draftStats(drafts: Draft[]): DraftStats {
  let carousels = 0;
  let slides = 0;
  for (const draft of drafts) {
    if (draft.mode === "carousel") {
      carousels += 1;
      slides += Math.max(1, draft.slides.length);
    } else {
      slides += 1;
    }
  }
  return { total: drafts.length, carousels, singles: drafts.length - carousels, slides };
}

export function relativeTime(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const diff = Math.max(0, now - time);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "เมื่อสักครู่";
  if (diff < hour) return `${Math.floor(diff / minute)} นาทีที่แล้ว`;
  if (diff < day) return `${Math.floor(diff / hour)} ชั่วโมงที่แล้ว`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} วันที่แล้ว`;
  return new Date(time).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
}

export function slugify(text: string): string {
  return String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function suggestFilename(draft: Draft, slideIndex = 0, slideTotal = 1, scale = 1): string {
  const base = slugify(draft.title) || slugify(draft.tags[0] ?? "") || "graphic";
  const slidePart = slideTotal > 1 ? `-slide-${slideIndex + 1}` : "";
  return `${base}${slidePart}-${scale}x.png`;
}
