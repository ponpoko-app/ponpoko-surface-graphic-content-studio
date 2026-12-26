import { escapeHtml } from "@ponpoko-app/surface-sdk/ui";
import { formatTags, relativeTime, slideCount } from "../../src/draftModel";
import { describeTemplate } from "../../src/templates";
import { aspectOf } from "../../src/theme";
import type { Draft, Template, Theme } from "../../src/types";

export interface ThemeLookup {
  (id: string): Theme;
}

export function renderDraftList(drafts: Draft[], activeId: string, themeOf: ThemeLookup): string {
  return drafts
    .map(draft => {
      const theme = themeOf(draft.themeId);
      const slides = slideCount(draft);
      const meta = `${theme.name} · ${draft.aspect} · ${slides > 1 ? `${slides} สไลด์` : "การ์ดเดี่ยว"}`;
      const selected = draft.id === activeId;
      return `<div class="gcs-row" role="listitem" data-draft-open="${escapeHtml(draft.id)}" data-selected="${selected ? "true" : "false"}" tabindex="0" aria-current="${selected ? "true" : "false"}">
        <span class="gcs-row-thumb"><canvas data-thumb-draft="${escapeHtml(draft.id)}" width="80" height="80"></canvas></span>
        <span class="gcs-row-main">
          <span class="gcs-row-title" title="${escapeHtml(draft.title || "การ์ดไม่มีหัวข้อ")}">${escapeHtml(draft.title || "การ์ดไม่มีหัวข้อ")}</span>
          <span class="gcs-row-sub">${escapeHtml(meta)}</span>
          <span class="gcs-row-sub">${escapeHtml(relativeTime(draft.updatedAt))}</span>
        </span>
        <span class="gcs-row-actions">
          <button class="pp-icon-button" type="button" data-draft-duplicate="${escapeHtml(draft.id)}" aria-label="ทำสำเนาดราฟต์" data-pp-tooltip="ทำสำเนา">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 9h9v9H9zM6 15V6h9"/></svg>
          </button>
        </span>
      </div>`;
    })
    .join("");
}

export function renderThemeList(themes: Theme[], activeId: string): string {
  return themes
    .map(theme => {
      const selected = theme.id === activeId;
      const note = theme.isPreset ? "Preset" : "ของฉัน";
      return `<button class="gcs-swatch" type="button" data-theme-pick="${escapeHtml(theme.id)}" data-selected="${selected ? "true" : "false"}" aria-pressed="${selected ? "true" : "false"}">
        <span class="gcs-swatch-preview" style="background:${escapeHtml(theme.bg)};--swatch-accent:${escapeHtml(theme.accent)}"></span>
        <span class="gcs-swatch-name" title="${escapeHtml(theme.name)}">${escapeHtml(theme.name)}<span class="gcs-swatch-note">${note}</span></span>
      </button>`;
    })
    .join("");
}

export function renderTemplateList(templates: Template[], activeId: string): string {
  const noneSelected = !activeId;
  const noneRow = `<div class="gcs-row" data-template-pick="" data-selected="${noneSelected ? "true" : "false"}" role="listitem" tabindex="0">
    <span class="gcs-row-main">
      <span class="gcs-row-title">ไม่มีเทมเพลต</span>
      <span class="gcs-row-sub">เนื้อหาล้วน ไม่มีลายน้ำหรือฟุตเตอร์</span>
    </span>
  </div>`;
  const rows = templates
    .map(template => {
      const selected = template.id === activeId;
      return `<div class="gcs-row" data-template-pick="${escapeHtml(template.id)}" data-selected="${selected ? "true" : "false"}" role="listitem" tabindex="0">
        <span class="gcs-row-main">
          <span class="gcs-row-title" title="${escapeHtml(template.name)}">${escapeHtml(template.name)}</span>
          <span class="gcs-row-sub">${escapeHtml(describeTemplate(template))}</span>
        </span>
      </div>`;
    })
    .join("");
  return noneRow + rows;
}

export function renderSlideStrip(draft: Draft, activeIndex: number): string {
  const total = draft.slides.length;
  return draft.slides
    .map((slide, index) => {
      const selected = index === activeIndex;
      const excerpt = slide.title || "ยังไม่มีหัวข้อ";
      return `<div class="gcs-slide-row" data-slide-open="${escapeHtml(slide.id)}" data-selected="${selected ? "true" : "false"}" tabindex="0" role="button" aria-label="สไลด์ที่ ${index + 1}">
        <div class="gcs-slide-row-head">
          <span class="gcs-slide-index">${index + 1}</span>
          <span class="gcs-slide-actions">
            <button type="button" data-slide-move="${escapeHtml(slide.id)}" data-direction="-1" ${index === 0 ? "disabled" : ""} aria-label="เลื่อนสไลด์ขึ้น" data-pp-tooltip="เลื่อนขึ้น">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
            </button>
            <button type="button" data-slide-move="${escapeHtml(slide.id)}" data-direction="1" ${index === total - 1 ? "disabled" : ""} aria-label="เลื่อนสไลด์ลง" data-pp-tooltip="เลื่อนลง">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
            </button>
            <button type="button" data-slide-remove="${escapeHtml(slide.id)}" ${total <= 1 ? "disabled" : ""} aria-label="ลบสไลด์" data-pp-tooltip="ลบสไลด์">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </span>
        </div>
        <span class="gcs-slide-excerpt">${escapeHtml(excerpt)}</span>
      </div>`;
    })
    .join("");
}

export function renderStageMeta(draft: Draft, scale: number): string {
  const aspect = aspectOf(draft.aspect);
  return `<span class="pp-num">${Math.round(aspect.width * scale)} × ${Math.round(aspect.height * scale)} px</span>`;
}

export function renderTagChips(tags: string[]): string {
  if (!tags.length) return "";
  return tags.map(tag => `<span class="pp-chip">${escapeHtml(tag)}</span>`).join("");
}

export function tagFieldValue(draft: Draft): string {
  return formatTags(draft.tags);
}

export function renderStateBox(state: "loading" | "empty" | "error", message: string, loaderHtml: string): string {
  if (state === "loading") {
    return `<div class="gcs-state" role="status">${loaderHtml}<span>${escapeHtml(message)}</span></div>`;
  }
  if (state === "error") {
    return `<div class="gcs-state" data-state="error" role="alert">
      <span>${escapeHtml(message)}</span>
      <button class="pp-button" type="button" data-pp-backend-refresh>ลองใหม่</button>
    </div>`;
  }
  return `<div class="gcs-state" role="status"><span>${escapeHtml(message)}</span></div>`;
}
