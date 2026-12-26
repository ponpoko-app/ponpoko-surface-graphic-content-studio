import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { createBackendServer, getSurfaceDataDir, readAttachmentFile } from "@ponpoko-app/surface-sdk/backend";
import type { Draft, Template, Theme } from "../src/types";
import { openStudioDb } from "./db";
import { buildSeed } from "./seed";

let dbPromise: Promise<ReturnType<typeof openStudioDb>> | null = null;

async function getDb() {
  if (!dbPromise) {
    dbPromise = getSurfaceDataDir().then(dir => openStudioDb({ dataDir: dir }));
  }
  try {
    return await dbPromise;
  } catch (error) {
    dbPromise = null;
    throw error;
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; mime: string } {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("ข้อมูลภาพไม่ถูกต้อง");
  const mime = match[1] || "application/octet-stream";
  const payload = match[3] || "";
  const buffer = match[2] ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");
  if (!buffer.length) throw new Error("ไฟล์ภาพว่างเปล่า");
  return { buffer, mime };
}

function safeName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || `slide-${Date.now()}.png`;
}

createBackendServer({
  "app.status": async () => {
    const db = await getDb();
    return { ok: true, dbPath: db.dbPath, counts: db.counts() };
  },
  "drafts.list": async () => {
    const db = await getDb();
    return { drafts: db.listDrafts() };
  },
  "drafts.save": async params => {
    const db = await getDb();
    const payload = record(params);
    return { draft: db.saveDraft(payload.draft as Draft) };
  },
  "drafts.delete": async params => {
    const db = await getDb();
    const payload = record(params);
    return { ok: db.deleteDraft(String(payload.id ?? "")) };
  },
  "drafts.duplicate": async params => {
    const db = await getDb();
    const payload = record(params);
    return { draft: db.duplicateDraft(String(payload.id ?? "")) };
  },
  "themes.list": async () => {
    const db = await getDb();
    return { themes: db.listThemes() };
  },
  "themes.save": async params => {
    const db = await getDb();
    const payload = record(params);
    return { theme: db.saveTheme(payload.theme as Theme) };
  },
  "themes.delete": async params => {
    const db = await getDb();
    const payload = record(params);
    return { ok: db.deleteTheme(String(payload.id ?? "")) };
  },
  "templates.list": async () => {
    const db = await getDb();
    return { templates: db.listTemplates() };
  },
  "templates.save": async params => {
    const db = await getDb();
    const payload = record(params);
    return { template: db.saveTemplate(payload.template as Template) };
  },
  "templates.delete": async params => {
    const db = await getDb();
    const payload = record(params);
    return { ok: db.deleteTemplate(String(payload.id ?? "")) };
  },
  "templates.duplicate": async params => {
    const db = await getDb();
    const payload = record(params);
    return { template: db.duplicateTemplate(String(payload.id ?? "")) };
  },
  "seed.apply": async () => {
    const db = await getDb();
    db.insertMissing(buildSeed());
    return { drafts: db.listDrafts(), themes: db.listThemes(), templates: db.listTemplates() };
  },
  "image.read": async params => {
    const payload = record(params);
    const path = String(payload.path ?? "");
    if (!path) throw new Error("ไม่ได้เลือกรูปภาพ");
    const file = await readAttachmentFile(path, { maxBytes: 8 * 1024 * 1024 });
    if (file.kind !== "image") throw new Error("ไฟล์ที่เลือกไม่ใช่รูปภาพ (PNG, JPG หรือ WebP)");
    return {
      name: file.name,
      mime: file.mime,
      bytes: file.bytes,
      dataUrl: `data:${file.mime};base64,${file.dataBase64}`,
    };
  },
  "export.save": async params => {
    const payload = record(params);
    const path = String(payload.path ?? "").trim();
    const dataUrl = String(payload.dataUrl ?? "");
    if (!path || !isAbsolute(path)) throw new Error("ต้องระบุตำแหน่งไฟล์แบบเต็มเพื่อบันทึก PNG");
    if (!/\.png$/i.test(path)) throw new Error("บันทึกได้เฉพาะนามสกุล .png");
    const { buffer } = decodeDataUrl(dataUrl);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, buffer);
    return { path, bytes: buffer.length, fallback: false };
  },
  "export.save_folder": async params => {
    const payload = record(params);
    const dir = String(payload.dir ?? "").trim();
    if (!dir || !isAbsolute(dir)) throw new Error("ต้องเลือกโฟลเดอร์สำหรับบันทึกสไลด์");
    const info = await stat(dir);
    if (!info.isDirectory()) throw new Error("ปลายทางที่เลือกไม่ใช่โฟลเดอร์");
    const list = Array.isArray(payload.files) ? (payload.files as Record<string, unknown>[]) : [];
    const written: { name: string; path: string; bytes: number }[] = [];
    for (const item of list) {
      const name = safeName(String(item?.name ?? ""));
      const { buffer } = decodeDataUrl(String(item?.dataUrl ?? ""));
      const target = join(dir, name);
      await writeFile(target, buffer);
      written.push({ name, path: target, bytes: buffer.length });
    }
    return { dir, files: written };
  },
});
