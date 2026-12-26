import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  activeSlides,
  addSlide,
  blankDraft,
  draftStats,
  duplicateDraftModel,
  filterDrafts,
  formatTags,
  moveSlide,
  normalizeDraft,
  parseTags,
  removeSlide,
  slideCount,
  suggestFilename,
  updateSlide,
} from "../src/draftModel";
import { wrapText } from "../src/render";
import { blankTemplate, describeTemplate, duplicateTemplate, normalizeTemplate, FRAME_KINDS, WATERMARK_POSITIONS } from "../src/templates";
import { aspectOf, ASPECTS, blankTheme, contrastRatio, duplicateTheme, findTheme, hexToRgba, mixHex, PRESET_THEMES, readableOn } from "../src/theme";
import { buildSeed } from "../backend/seed";
import { openStudioDb } from "../backend/db";

describe("aspects and themes", () => {
  test("four aspects with real pixel sizes", () => {
    expect(ASPECTS.map(item => item.id)).toEqual(["1:1", "4:5", "16:9", "9:16"]);
    expect(aspectOf("4:5").width).toBe(1080);
    expect(aspectOf("4:5").height).toBe(1350);
    expect(aspectOf("16:9").width).toBe(1920);
    expect(aspectOf("9:16").height).toBe(1920);
    expect(aspectOf("unknown").id).toBe("4:5");
  });

  test("five presets are read-only and custom themes are separate", () => {
    expect(PRESET_THEMES.map(theme => theme.name)).toEqual(["Daylight", "Midnight", "Soft Paper", "Ocean", "Sunset"]);
    expect(PRESET_THEMES.every(theme => theme.isPreset)).toBe(true);
    const custom = blankTheme();
    expect(custom.isPreset).toBe(false);
    expect(findTheme(custom.id, [custom]).id).toBe(custom.id);
    expect(findTheme("missing", []).id).toBe("preset-daylight");
  });

  test("duplicate theme produces a new id and name", () => {
    const original = PRESET_THEMES[3];
    const copy = duplicateTheme(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.isPreset).toBe(false);
    expect(copy.name).toContain(original.name);
  });

  test("colour helpers keep readable contrast", () => {
    expect(hexToRgba("#112233", 0.5)).toBe("rgba(17, 34, 51, 0.5)");
    expect(hexToRgba("#abc", 1)).toBe("rgba(170, 187, 204, 1)");
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(readableOn("#ffffff")).toBe("#111111");
    expect(readableOn("#0b1b2b")).toBe("#ffffff");
    for (const theme of PRESET_THEMES) {
      expect(contrastRatio(theme.text, theme.card)).toBeGreaterThan(4.5);
      expect(contrastRatio(readableOn(theme.accent), theme.accent)).toBeGreaterThan(4.5);
    }
  });
});

describe("templates", () => {
  test("has six frame kinds and five watermark positions", () => {
    expect(FRAME_KINDS.map(item => item.id)).toEqual(["none", "hairline", "double", "rounded", "editorial", "macos"]);
    expect(WATERMARK_POSITIONS.map(item => item.id)).toEqual(["top-left", "top-right", "bottom-left", "bottom-right", "center-diagonal"]);
  });

  test("blank template defaults and description", () => {
    const template = blankTemplate();
    expect(template.watermark.enabled).toBe(false);
    expect(template.footer.enabled).toBe(true);
    expect(describeTemplate(null)).toBe("ไม่มีเทมเพลต");
    expect(describeTemplate(template)).toContain("ฟุตเตอร์");
  });

  test("normalize clamps out-of-range values", () => {
    const normalized = normalizeTemplate({
      id: "t1",
      name: "  Brand Mint  ",
      watermark: { enabled: true, text: "@x", position: "top-right", opacity: 9, size: 900 },
      footer: { enabled: false, brand: "", contact: "", showPageNumbers: false, showDivider: false },
      frame: { kind: "double", thickness: 99, padding: 1, shadow: true },
    });
    expect(normalized.name).toBe("Brand Mint");
    expect(normalized.watermark.opacity).toBeLessThanOrEqual(1);
    expect(normalized.watermark.size).toBeLessThanOrEqual(64);
    expect(normalized.frame.thickness).toBeLessThanOrEqual(14);
    expect(normalized.frame.padding).toBeGreaterThanOrEqual(8);
    expect(normalized.footer.enabled).toBe(false);
  });

  test("duplicate makes a fresh id", () => {
    const original = blankTemplate();
    const copy = duplicateTemplate(original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toContain("สำเนา");
  });
});

describe("draft model", () => {
  test("parseTags splits Thai and latin separators and dedupes", () => {
    expect(parseTags("คอนเทนต์, โซเชียล，#Brand 、brand")).toEqual(["คอนเทนต์", "โซเชียล", "Brand"]);
    expect(parseTags("  , , ")).toEqual([]);
    expect(formatTags(["a", "b"])).toBe("a, b");
  });

  test("carousel add, reorder and remove protect the last slide", () => {
    let draft = blankDraft();
    draft = { ...draft, mode: "carousel" };
    draft = addSlide(addSlide(draft));
    expect(draft.slides.length).toBe(3);
    const [first, second] = draft.slides;
    const moved = moveSlide(draft, second.id, -1);
    expect(moved.slides[0].id).toBe(second.id);
    expect(moved.slides[1].id).toBe(first.id);
    expect(moveSlide(moved, second.id, -1).slides[0].id).toBe(second.id);
    let trimmed = removeSlide(draft, first.id);
    trimmed = removeSlide(trimmed, trimmed.slides[0].id);
    const lastId = trimmed.slides[0].id;
    expect(removeSlide(trimmed, lastId).slides.length).toBe(1);
  });

  test("single mode exposes exactly one slide while carousel exposes all", () => {
    const draft = { ...addSlide(blankDraft()), mode: "carousel" as const };
    expect(activeSlides(draft).length).toBe(2);
    expect(activeSlides({ ...draft, mode: "single" }).length).toBe(1);
    expect(slideCount({ ...draft, mode: "single" })).toBe(1);
    expect(slideCount(draft)).toBe(2);
  });

  test("updateSlide only touches the target slide", () => {
    const draft = addSlide({ ...blankDraft(), mode: "carousel" });
    const target = draft.slides[1];
    const updated = updateSlide(draft, target.id, { title: "หัวข้อใหม่" });
    expect(updated.slides[1].title).toBe("หัวข้อใหม่");
    expect(updated.slides[0].title).toBe("");
  });

  test("normalizeDraft survives missing fields", () => {
    const draft = normalizeDraft({ title: "x", slides: [] as never });
    expect(draft.slides.length).toBe(1);
    expect(draft.aspect).toBe("4:5");
    expect(draft.mode).toBe("single");
  });

  test("duplicate draft copies slides with new ids", () => {
    const draft = addSlide({ ...blankDraft(), mode: "carousel", title: "ต้นฉบับ" });
    const copy = duplicateDraftModel(draft);
    expect(copy.id).not.toBe(draft.id);
    expect(copy.slides.length).toBe(draft.slides.length);
    expect(copy.slides[0].id).not.toBe(draft.slides[0].id);
    expect(copy.title).toContain("สำเนา");
  });

  test("filterDrafts searches text, theme, aspect and missing template", () => {
    const a: Draft = { ...blankDraft(), id: "a", title: "โพสต์ขายของ", tags: ["โปร"], themeId: "preset-ocean", templateId: "" };
    const b: Draft = { ...blankDraft(), id: "b", title: "คารูเซล", caption: "รายละเอียดยาว", themeId: "seed-x", templateId: "tpl-1", aspect: "16:9" };
    const base = { query: "", themeId: "all", templateId: "all", aspect: "all" };
    expect(filterDrafts([a, b], { ...base, query: "โพสต์" }).map(item => item.id)).toEqual(["a"]);
    expect(filterDrafts([a, b], { ...base, themeId: "seed-x" }).map(item => item.id)).toEqual(["b"]);
    expect(filterDrafts([a, b], { ...base, templateId: "none" }).map(item => item.id)).toEqual(["a"]);
    expect(filterDrafts([a, b], { ...base, aspect: "16:9" }).map(item => item.id)).toEqual(["b"]);
    expect(filterDrafts([a, b], base).length).toBe(2);
  });

  test("stats and filename suggestions", () => {
    const seed = buildSeed();
    const stats = draftStats(seed.drafts);
    expect(stats.total).toBe(2);
    expect(stats.carousels).toBe(1);
    expect(stats.singles).toBe(1);
    expect(stats.slides).toBe(5);
    expect(suggestFilename({ ...blankDraft(), title: "Launch Day 2026" }, 1, 4, 2)).toBe("launch-day-2026-slide-2-2x.png");
    expect(suggestFilename({ ...blankDraft(), title: "หัวข้อไทยล้วน" })).toBe("graphic-1x.png");
  });
});

describe("Thai text wrapping", () => {
  test("never splits a Thai combining mark from its base", () => {
    const measure = (text: string) => text.length * 10;
    const lines = wrapText(measure, "สวัสดีครับวันนี้เรามาทำการ์ดสวย ๆ", 90);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.text.length).toBeGreaterThan(0);
      expect(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(line.text)).toBe(false);
    }
    expect(lines.map(line => line.text).join("").replace(/\s/g, "")).toBe("สวัสดีครับวันนี้เรามาทำการ์ดสวยๆ");
  });

  test("expands long single words into multiple lines", () => {
    const measure = (text: string) => text.length * 10;
    const lines = wrapText(measure, "aaaaaaaaaaaaaaaaaaaa", 50);
    expect(lines.length).toBe(4);
  });
});

describe("sqlite store", () => {
  test("seed, save, duplicate and delete round-trip", () => {
    const dir = mkdtempSync(join(tmpdir(), "gcs-test-"));
    try {
      const db = openStudioDb({ dataDir: dir });
      const seed = buildSeed();
      expect(seed.themes.length).toBe(2);
      expect(seed.templates.length).toBe(2);
      expect(seed.drafts.length).toBe(2);
      const inserted = db.insertMissing(seed);
      expect(inserted).toEqual({ drafts: 2, themes: 2, templates: 2 });
      expect(db.counts()).toEqual({ drafts: 2, themes: 2, templates: 2 });
      expect(db.insertMissing(seed)).toEqual({ drafts: 0, themes: 0, templates: 0 });

      const drafts = db.listDrafts();
      expect(drafts[0].updatedAt).toBe("2026-01-10T14:05:00.000Z");
      const carousel = drafts.find(item => item.mode === "carousel")!;
      expect(carousel.slides.length).toBe(4);
      expect(carousel.tags.length).toBe(2);

      const saved = db.saveDraft({ ...carousel, title: "แก้ไขแล้ว", tags: ["ก", "ข"] });
      expect(saved.title).toBe("แก้ไขแล้ว");
      expect(db.getDraft(carousel.id)?.tags).toEqual(["ก", "ข"]);

      const copy = db.duplicateDraft(carousel.id);
      expect(copy.id).not.toBe(carousel.id);
      expect(copy.title).toContain("สำเนา");
      expect(db.counts().drafts).toBe(3);

      expect(db.deleteDraft(copy.id)).toBe(true);
      expect(db.counts().drafts).toBe(2);

      const dupTemplate = db.duplicateTemplate(seed.templates[0].id);
      expect(dupTemplate.name).toContain("สำเนา");
      expect(dupTemplate.watermark.enabled).toBe(false);
      expect(db.counts().templates).toBe(3);

      const theme = seed.themes[0];
      const updatedTheme = db.saveTheme({ ...theme, accent: "#123456" });
      expect(db.listThemes().find(item => item.id === theme.id)?.accent).toBe("#123456");
      expect(updatedTheme.gradientDir).toBe("diagonal");
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
