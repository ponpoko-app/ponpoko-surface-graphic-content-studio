import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { normalizeImageLayers } from "../src/imageLayers";
import type { Draft, FooterConfig, FrameConfig, Slide, Template, Theme, WatermarkConfig } from "../src/types";

export interface StudioDbOptions {
  dataDir?: string;
  dbPath?: string;
}

export interface StudioDb {
  dbPath: string;
  close(): void;
  counts(): { drafts: number; themes: number; templates: number };
  listDrafts(): Draft[];
  getDraft(id: string): Draft | null;
  saveDraft(draft: Draft): Draft;
  deleteDraft(id: string): boolean;
  duplicateDraft(id: string): Draft;
  listThemes(): Theme[];
  saveTheme(theme: Theme): Theme;
  deleteTheme(id: string): boolean;
  listTemplates(): Template[];
  saveTemplate(template: Template): Template;
  deleteTemplate(id: string): boolean;
  duplicateTemplate(id: string): Template;
  insertMissing(data: { drafts: Draft[]; themes: Theme[]; templates: Template[] }): { drafts: number; themes: number; templates: number };
}

function resolveDbPath(options: StudioDbOptions): string {
  if (options.dbPath) return options.dbPath;
  const dir = (options.dataDir ?? process.env.PONPOKO_DATA_DIR ?? "").trim();
  if (!dir) throw new Error("Surface data directory is not configured.");
  mkdirSync(dir, { recursive: true });
  return join(dir, "studio.sqlite");
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function stringList(raw: unknown): string[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.map(item => text(item)).filter(item => item.length > 0);
}

function cleanSlides(raw: unknown): Slide[] {
  const parsed = parseJson<unknown>(raw, []);
  const source = Array.isArray(parsed) ? parsed : [];
  const slides = source.map((item, index) => {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      id: text(record.id) || `slide-${index + 1}-${crypto.randomUUID()}`,
      title: text(record.title),
      subtitle: text(record.subtitle),
    };
  });
  return slides.length ? slides : [{ id: crypto.randomUUID(), title: "", subtitle: "" }];
}

function cleanAspect(value: unknown): Draft["aspect"] {
  return value === "1:1" || value === "4:5" || value === "16:9" || value === "9:16" ? value : "4:5";
}

function cleanMode(value: unknown): Draft["mode"] {
  return value === "carousel" ? "carousel" : "single";
}

function cleanWatermark(raw: unknown): WatermarkConfig {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const position = record.position;
  const allowed = ["top-left", "top-right", "bottom-left", "bottom-right", "center-diagonal"];
  return {
    enabled: bool(record.enabled, false),
    text: text(record.text, "@mybrand"),
    position: typeof position === "string" && allowed.includes(position) ? (position as WatermarkConfig["position"]) : "bottom-right",
    opacity: Math.min(1, Math.max(0.02, num(record.opacity, 0.45))),
    size: Math.min(64, Math.max(8, num(record.size, 16))),
  };
}

function cleanFooter(raw: unknown): FooterConfig {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    enabled: bool(record.enabled, true),
    brand: text(record.brand),
    contact: text(record.contact),
    showPageNumbers: bool(record.showPageNumbers, true),
    showDivider: bool(record.showDivider, true),
  };
}

function cleanFrame(raw: unknown): FrameConfig {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const allowed = ["none", "hairline", "double", "rounded", "editorial", "macos"];
  const kind = typeof record.kind === "string" && allowed.includes(record.kind) ? (record.kind as FrameConfig["kind"]) : "hairline";
  return {
    kind,
    thickness: Math.min(14, Math.max(1, num(record.thickness, 2))),
    padding: Math.min(96, Math.max(8, num(record.padding, 32))),
    shadow: bool(record.shadow, false),
  };
}

function rowToDraft(row: Record<string, unknown>): Draft {
  return {
    id: text(row.id),
    title: text(row.title),
    subtitle: text(row.subtitle),
    tags: stringList(row.tags_json),
    caption: text(row.caption),
    mode: cleanMode(row.mode),
    aspect: cleanAspect(row.aspect),
    themeId: text(row.theme_id, "preset-daylight"),
    templateId: text(row.template_id),
    imageDataUrl: text(row.image_data_url),
    imageLayers: normalizeImageLayers(parseJson<unknown>(row.image_layers_json, {})),
    slides: cleanSlides(row.slides_json),
    updatedAt: text(row.updated_at) || new Date().toISOString(),
  };
}

function rowToTheme(row: Record<string, unknown>): Theme {
  const dir = row.gradient_dir;
  const allowed = ["vertical", "diagonal", "horizontal", "radial"];
  return {
    id: text(row.id),
    name: text(row.name, "ธีม"),
    isPreset: false,
    bg: text(row.bg, "#f5f1e8"),
    card: text(row.card, "#ffffff"),
    text: text(row.text, "#1b1b1b"),
    muted: text(row.muted, "#6b6b6b"),
    accent: text(row.accent, "#2f6f4f"),
    gradientDir: typeof dir === "string" && allowed.includes(dir) ? (dir as Theme["gradientDir"]) : "diagonal",
    createdAt: text(row.created_at) || new Date().toISOString(),
  };
}

function rowToTemplate(row: Record<string, unknown>): Template {
  return {
    id: text(row.id),
    name: text(row.name, "เทมเพลต"),
    watermark: cleanWatermark(parseJson<unknown>(row.watermark_json, {})),
    footer: cleanFooter(parseJson<unknown>(row.footer_json, {})),
    frame: cleanFrame(parseJson<unknown>(row.frame_json, {})),
    createdAt: text(row.created_at) || new Date().toISOString(),
  };
}

export function openStudioDb(options: StudioDbOptions = {}): StudioDb {
  const dbPath = resolveDbPath(options);
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath, { create: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  db.run(`CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    subtitle TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    caption TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT 'single',
    aspect TEXT NOT NULL DEFAULT '4:5',
    theme_id TEXT NOT NULL DEFAULT 'preset-daylight',
    template_id TEXT NOT NULL DEFAULT '',
    image_data_url TEXT NOT NULL DEFAULT '',
    image_layers_json TEXT NOT NULL DEFAULT '{}',
    slides_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  )`);
  try {
    db.run("ALTER TABLE drafts ADD COLUMN image_layers_json TEXT NOT NULL DEFAULT '{}'");
  } catch {}
  db.run(`CREATE TABLE IF NOT EXISTS themes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    bg TEXT NOT NULL,
    card TEXT NOT NULL,
    text TEXT NOT NULL,
    muted TEXT NOT NULL,
    accent TEXT NOT NULL,
    gradient_dir TEXT NOT NULL DEFAULT 'diagonal',
    created_at TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    watermark_json TEXT NOT NULL DEFAULT '{}',
    footer_json TEXT NOT NULL DEFAULT '{}',
    frame_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`);

  const draftColumns = "id, title, subtitle, tags_json, caption, mode, aspect, theme_id, template_id, image_data_url, image_layers_json, slides_json, updated_at";

  function saveDraft(input: Draft): Draft {
    const id = text(input?.id) || crypto.randomUUID();
    const updatedAt = text(input?.updatedAt) || new Date().toISOString();
    const draft: Draft = {
      id,
      title: text(input?.title),
      subtitle: text(input?.subtitle),
      tags: Array.isArray(input?.tags) ? input.tags.map(tag => text(tag)).filter(Boolean) : [],
      caption: text(input?.caption),
      mode: cleanMode(input?.mode),
      aspect: cleanAspect(input?.aspect),
      themeId: text(input?.themeId, "preset-daylight"),
      templateId: text(input?.templateId),
      imageDataUrl: text(input?.imageDataUrl),
      imageLayers: normalizeImageLayers(input?.imageLayers),
      slides: cleanSlides(JSON.stringify(Array.isArray(input?.slides) ? input.slides : [])),
      updatedAt,
    };
    db.query(`INSERT INTO drafts (${draftColumns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle, tags_json = excluded.tags_json,
      caption = excluded.caption, mode = excluded.mode, aspect = excluded.aspect, theme_id = excluded.theme_id,
      template_id = excluded.template_id, image_data_url = excluded.image_data_url, image_layers_json = excluded.image_layers_json,
      slides_json = excluded.slides_json, updated_at = excluded.updated_at`).run(
      draft.id,
      draft.title,
      draft.subtitle,
      JSON.stringify(draft.tags),
      draft.caption,
      draft.mode,
      draft.aspect,
      draft.themeId,
      draft.templateId,
      draft.imageDataUrl,
      JSON.stringify(draft.imageLayers ?? {}),
      JSON.stringify(draft.slides),
      draft.updatedAt,
    );
    return draft;
  }

  function getDraft(id: string): Draft | null {
    const row = db.query(`SELECT ${draftColumns} FROM drafts WHERE id = ?`).get(id) as Record<string, unknown> | null;
    return row ? rowToDraft(row) : null;
  }

  function listDrafts(): Draft[] {
    const rows = db.query(`SELECT ${draftColumns} FROM drafts ORDER BY updated_at DESC`).all() as Record<string, unknown>[];
    return rows.map(rowToDraft);
  }

  function duplicateDraft(id: string): Draft {
    const source = getDraft(id);
    if (!source) throw new Error("ไม่พบดราฟต์ที่ต้องการทำสำเนา");
    const copy: Draft = {
      ...source,
      id: crypto.randomUUID(),
      title: `${source.title || "การ์ด"} (สำเนา)`,
      slides: source.slides.map(slide => ({ ...slide, id: crypto.randomUUID() })),
      updatedAt: new Date().toISOString(),
    };
    return saveDraft(copy);
  }

  function saveTheme(input: Theme): Theme {
    const id = text(input?.id) || crypto.randomUUID();
    const theme: Theme = {
      id,
      name: text(input?.name, "ธีม").trim() || "ธีม",
      isPreset: false,
      bg: text(input?.bg, "#f5f1e8"),
      card: text(input?.card, "#ffffff"),
      text: text(input?.text, "#1b1b1b"),
      muted: text(input?.muted, "#6b6b6b"),
      accent: text(input?.accent, "#2f6f4f"),
      gradientDir: text(input?.gradientDir, "diagonal") as Theme["gradientDir"],
      createdAt: text(input?.createdAt) || new Date().toISOString(),
    };
    db.query(`INSERT INTO themes (id, name, bg, card, text, muted, accent, gradient_dir, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, bg = excluded.bg, card = excluded.card, text = excluded.text,
      muted = excluded.muted, accent = excluded.accent, gradient_dir = excluded.gradient_dir`).run(
      theme.id, theme.name, theme.bg, theme.card, theme.text, theme.muted, theme.accent, theme.gradientDir, theme.createdAt,
    );
    return theme;
  }

  function listThemes(): Theme[] {
    const rows = db.query("SELECT id, name, bg, card, text, muted, accent, gradient_dir, created_at FROM themes ORDER BY created_at ASC").all() as Record<string, unknown>[];
    return rows.map(rowToTheme);
  }

  function saveTemplate(input: Template): Template {
    const id = text(input?.id) || crypto.randomUUID();
    const template: Template = {
      id,
      name: text(input?.name, "เทมเพลต").trim() || "เทมเพลต",
      watermark: cleanWatermark(input?.watermark),
      footer: cleanFooter(input?.footer),
      frame: cleanFrame(input?.frame),
      createdAt: text(input?.createdAt) || new Date().toISOString(),
    };
    db.query(`INSERT INTO templates (id, name, watermark_json, footer_json, frame_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, watermark_json = excluded.watermark_json,
      footer_json = excluded.footer_json, frame_json = excluded.frame_json`).run(
      template.id, template.name, JSON.stringify(template.watermark), JSON.stringify(template.footer), JSON.stringify(template.frame), template.createdAt,
    );
    return template;
  }

  function listTemplates(): Template[] {
    const rows = db.query("SELECT id, name, watermark_json, footer_json, frame_json, created_at FROM templates ORDER BY created_at ASC").all() as Record<string, unknown>[];
    return rows.map(rowToTemplate);
  }

  function getTemplate(id: string): Template | null {
    const row = db.query("SELECT id, name, watermark_json, footer_json, frame_json, created_at FROM templates WHERE id = ?").get(id) as Record<string, unknown> | null;
    return row ? rowToTemplate(row) : null;
  }

  function duplicateTemplate(id: string): Template {
    const source = getTemplate(id);
    if (!source) throw new Error("ไม่พบเทมเพลตที่ต้องการทำสำเนา");
    return saveTemplate({
      ...source,
      id: crypto.randomUUID(),
      name: `${source.name} (สำเนา)`,
      createdAt: new Date().toISOString(),
    });
  }

  return {
    dbPath,
    close() {
      db.close();
    },
    counts() {
      const row = db.query("SELECT (SELECT COUNT(*) FROM drafts) AS drafts, (SELECT COUNT(*) FROM themes) AS themes, (SELECT COUNT(*) FROM templates) AS templates").get() as { drafts: number; themes: number; templates: number };
      return { drafts: Number(row.drafts), themes: Number(row.themes), templates: Number(row.templates) };
    },
    listDrafts,
    getDraft,
    saveDraft,
    deleteDraft(id) {
      const result = db.query("DELETE FROM drafts WHERE id = ?").run(id);
      return result.changes > 0;
    },
    duplicateDraft,
    listThemes,
    saveTheme,
    deleteTheme(id) {
      const result = db.query("DELETE FROM themes WHERE id = ?").run(id);
      return result.changes > 0;
    },
    listTemplates,
    saveTemplate,
    deleteTemplate(id) {
      const result = db.query("DELETE FROM templates WHERE id = ?").run(id);
      return result.changes > 0;
    },
    duplicateTemplate,
    insertMissing(data) {
      let insertedDrafts = 0;
      let insertedThemes = 0;
      let insertedTemplates = 0;
      for (const theme of data.themes ?? []) {
        const exists = db.query("SELECT 1 AS found FROM themes WHERE id = ?").get(theme.id);
        if (!exists) {
          saveTheme(theme);
          insertedThemes += 1;
        }
      }
      for (const template of data.templates ?? []) {
        const exists = db.query("SELECT 1 AS found FROM templates WHERE id = ?").get(template.id);
        if (!exists) {
          saveTemplate(template);
          insertedTemplates += 1;
        }
      }
      for (const draft of data.drafts ?? []) {
        const exists = db.query("SELECT 1 AS found FROM drafts WHERE id = ?").get(draft.id);
        if (!exists) {
          saveDraft(draft);
          insertedDrafts += 1;
        }
      }
      return { drafts: insertedDrafts, themes: insertedThemes, templates: insertedTemplates };
    },
  };
}
