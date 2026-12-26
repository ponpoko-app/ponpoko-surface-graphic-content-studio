import { mountSurface } from "@ponpoko-app/surface-sdk";
import type { SurfaceClient } from "@ponpoko-app/surface-sdk";
import { confirmDialog, createPonpokoLoader, createToastManager, errorMessage, escapeHtml, initSurfaceTooltips } from "@ponpoko-app/surface-sdk/ui";
import { createStudioApi } from "../../src/api";
import { draftStats, filterDrafts, normalizeDraft, relativeTime } from "../../src/draftModel";
import { renderCardToCanvas } from "../../src/render";
import { aspectOf, findTheme, PRESET_THEMES } from "../../src/theme";
import { describeTemplate, normalizeTemplate } from "../../src/templates";
import type { BackendMethods, Draft, Template, Theme } from "../../src/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

void mountSurface(async ({ host, showBanner, clearBanner }) => {
  const toast = createToastManager();
  if (!host) {
    document.documentElement.dataset.ppReady = "true";
    $("lib-state").innerHTML = `<div class="gcs-state" data-state="error"><span>เปิดอยู่นอก Ponpoko จึงยังต่อ backend ไม่ได้</span></div>`;
    return;
  }

  const surfaceHost = host as SurfaceClient<BackendMethods>;
  const api = createStudioApi(surfaceHost);

  let drafts: Draft[] = [];
  let customThemes: Theme[] = [];
  let templates: Template[] = [];
  let selectedId = "";
  let state: "loading" | "ready" | "error" = "loading";

  const allThemes = () => [...PRESET_THEMES, ...customThemes];
  const themeOf = (id: string) => findTheme(id, customThemes);
  const templateOf = (id: string) => templates.find(template => template.id === id) ?? null;

  function fillFilters(): void {
    const themeSelect = $<HTMLSelectElement>("lib-filter-theme");
    const templateSelect = $<HTMLSelectElement>("lib-filter-template");
    const previousTheme = themeSelect.value || "all";
    const previousTemplate = templateSelect.value || "all";
    themeSelect.innerHTML = `<option value="all">ทุกธีม</option>${allThemes()
      .map(theme => `<option value="${escapeHtml(theme.id)}">${escapeHtml(theme.name)}</option>`)
      .join("")}`;
    templateSelect.innerHTML = `<option value="all">ทุกเทมเพลต</option><option value="none">ไม่มีเทมเพลต</option>${templates
      .map(template => `<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)}</option>`)
      .join("")}`;
    themeSelect.value = Array.from(themeSelect.options).some(option => option.value === previousTheme) ? previousTheme : "all";
    templateSelect.value = Array.from(templateSelect.options).some(option => option.value === previousTemplate) ? previousTemplate : "all";
  }

  function currentFilter() {
    return {
      query: $<HTMLInputElement>("lib-search").value,
      themeId: $<HTMLSelectElement>("lib-filter-theme").value || "all",
      templateId: $<HTMLSelectElement>("lib-filter-template").value || "all",
      aspect: $<HTMLSelectElement>("lib-filter-aspect").value || "all",
    };
  }

  function renderSummary(): void {
    const stats = draftStats(drafts);
    $("stat-drafts").textContent = String(stats.total);
    $("stat-carousels").textContent = String(stats.carousels);
    $("stat-slides").textContent = String(stats.slides);
    $("stat-themes").textContent = String(customThemes.length);
    $("stat-templates").textContent = String(templates.length);
    $("lib-status-right").textContent = `${stats.total} ดราฟต์ · ${stats.slides} สไลด์`;
  }

  function renderList(): void {
    const list = $("lib-list");
    const stateBox = $("lib-state");
    if (state === "loading") {
      stateBox.innerHTML = `<div class="gcs-state">${createPonpokoLoader({ size: 22, compact: true }).outerHTML}<span>กำลังโหลดคลังดราฟต์…</span></div>`;
      list.innerHTML = "";
      return;
    }
    if (state === "error") return;
    if (!drafts.length) {
      stateBox.innerHTML = `<div class="gcs-empty">
        <strong>ยังไม่มีดราฟต์ในคลัง</strong>
        <span>เริ่มสร้างการ์ดใหม่ หรือเพิ่มข้อมูลตัวอย่างเพื่อลองใช้งานทันที</span>
        <div class="pp-row">
          <button class="pp-button" type="button" data-lib-seed data-variant="primary">เพิ่มข้อมูลตัวอย่าง</button>
          <button class="pp-button" type="button" data-lib-new>สร้างการ์ดใหม่</button>
        </div>
      </div>`;
      list.innerHTML = "";
      renderDetail();
      return;
    }
    const filtered = filterDrafts(drafts, currentFilter());
    if (!filtered.length) {
      stateBox.innerHTML = `<div class="gcs-empty"><span>ไม่พบดราฟต์ที่ตรงกับตัวค้นหาหรือตัวกรอง</span></div>`;
      list.innerHTML = "";
      renderDetail();
      return;
    }
    stateBox.innerHTML = "";
    list.innerHTML = filtered
      .map(draft => {
        const theme = themeOf(draft.themeId);
        const template = templateOf(draft.templateId);
        const selected = draft.id === selectedId;
        const tags = draft.tags.slice(0, 4).map(tag => `<span class="pp-chip">${escapeHtml(tag)}</span>`).join("");
        return `<article class="gcs-lib-row" role="listitem" data-lib-open="${escapeHtml(draft.id)}" data-selected="${selected ? "true" : "false"}" tabindex="0" aria-current="${selected ? "true" : "false"}">
          <span class="gcs-thumb"><canvas data-lib-thumb="${escapeHtml(draft.id)}" width="120" height="120"></canvas></span>
          <span class="gcs-lib-row-main">
            <span class="gcs-lib-row-title">${escapeHtml(draft.title || "การ์ดไม่มีหัวข้อ")}</span>
            <span class="gcs-lib-row-meta">
              <span class="pp-badge">${escapeHtml(draft.aspect)}</span>
              <span>${escapeHtml(theme.name)}</span>
              <span>${escapeHtml(template ? template.name : "ไม่มีเทมเพลต")}</span>
              <span class="pp-num">${draft.mode === "carousel" ? `${draft.slides.length} สไลด์` : "การ์ดเดี่ยว"}</span>
              <span>${escapeHtml(relativeTime(draft.updatedAt))}</span>
            </span>
            <span class="gcs-chip-row">${tags}</span>
          </span>
          <span class="gcs-row-actions">
            <button class="pp-button" type="button" data-lib-duplicate="${escapeHtml(draft.id)}">ทำสำเนา</button>
          </span>
        </article>`;
      })
      .join("");
    paintThumbs();
    renderDetail();
  }

  function paintThumbs(): void {
    document.querySelectorAll<HTMLCanvasElement>("[data-lib-thumb]").forEach(target => {
      const draft = drafts.find(item => item.id === target.dataset.libThumb);
      if (!draft) return;
      const aspect = aspectOf(draft.aspect);
      try {
        renderCardToCanvas(
          target,
          {
            draft,
            theme: themeOf(draft.themeId),
            template: templateOf(draft.templateId),
            slideIndex: 0,
            slideTotal: draft.mode === "carousel" ? draft.slides.length : 1,
            scale: 120 / aspect.height,
            width: aspect.width,
            height: aspect.height,
          },
          null,
        );
      } catch {
        return;
      }
    });
  }

  function renderDetail(): void {
    const detail = $("lib-detail");
    const draft = drafts.find(item => item.id === selectedId);
    if (!draft) {
      detail.innerHTML = `<div class="gcs-empty"><strong>เลือกดราฟต์จากรายการ</strong><span>รายละเอียด แคปชัน และปุ่มจัดการจะแสดงที่นี่</span></div>`;
      return;
    }
    const theme = themeOf(draft.themeId);
    const template = templateOf(draft.templateId);
    detail.innerHTML = `
      <h2 class="pp-section-header">${escapeHtml(draft.title || "การ์ดไม่มีหัวข้อ")}</h2>
      <div class="gcs-chip-row">${draft.tags.map(tag => `<span class="pp-chip">${escapeHtml(tag)}</span>`).join("") || `<span class="pp-status">ไม่มีแท็ก</span>`}</div>
      <dl class="gcs-meta-list">
        <div class="gcs-meta-row"><dt>โหมด</dt><dd>${draft.mode === "carousel" ? `คารูเซล ${draft.slides.length} สไลด์` : "การ์ดเดี่ยว"}</dd></div>
        <div class="gcs-meta-row"><dt>อัตราส่วน</dt><dd class="pp-num">${escapeHtml(draft.aspect)} · ${aspectOf(draft.aspect).width}×${aspectOf(draft.aspect).height}</dd></div>
        <div class="gcs-meta-row"><dt>ธีม</dt><dd>${escapeHtml(theme.name)}</dd></div>
        <div class="gcs-meta-row"><dt>เทมเพลต</dt><dd>${escapeHtml(template ? template.name : "ไม่มีเทมเพลต")}</dd></div>
        <div class="gcs-meta-row"><dt>รายละเอียด</dt><dd>${escapeHtml(describeTemplate(template))}</dd></div>
        <div class="gcs-meta-row"><dt>ภาพประกอบ</dt><dd>${draft.imageDataUrl ? "มีภาพประกอบ" : "ไม่มี"}</dd></div>
        <div class="gcs-meta-row"><dt>อัปเดต</dt><dd>${escapeHtml(relativeTime(draft.updatedAt))}</dd></div>
      </dl>
      <h3 class="pp-section-header">แคปชันโพสต์</h3>
      <p class="gcs-lib-caption">${escapeHtml(draft.caption || "ยังไม่มีแคปชัน")}</p>
      <div class="pp-row">
        <button class="pp-button" type="button" data-lib-edit data-variant="primary">แก้ไขในตัวสร้าง</button>
        <button class="pp-button" type="button" data-lib-duplicate="${escapeHtml(draft.id)}">ทำสำเนา</button>
        <button class="pp-button" type="button" data-lib-delete="${escapeHtml(draft.id)}" data-variant="danger">ลบ</button>
      </div>`;
  }

  async function loadAll(): Promise<void> {
    state = "loading";
    renderList();
    try {
      await api.status();
      const [draftList, themes, templateList] = await Promise.all([api.listDrafts(), api.listThemes(), api.listTemplates()]);
      drafts = draftList.map(item => normalizeDraft(item));
      customThemes = themes.filter(theme => !theme.isPreset);
      templates = templateList.map(item => normalizeTemplate(item));
      state = "ready";
      clearBanner();
      fillFilters();
      if (!drafts.some(item => item.id === selectedId)) selectedId = drafts[0]?.id ?? "";
      renderSummary();
      renderList();
      $("lib-status-left").textContent = "เชื่อมต่อ backend แล้ว";
      document.documentElement.dataset.ppReady = "true";
    } catch (error) {
      state = "error";
      const message = `โหลดข้อมูลจาก backend ไม่สำเร็จ: ${errorMessage(error)}`;
      $("lib-state").innerHTML = `<div class="gcs-state" data-state="error" role="alert"><span>${escapeHtml(message)}</span><button class="pp-button" type="button" data-pp-backend-refresh>ลองใหม่</button></div>`;
      $("lib-list").innerHTML = "";
      showBanner(message);
      $("lib-status-left").textContent = "backend ใช้งานไม่ได้";
      document.documentElement.dataset.ppReady = "true";
    }
  }

  async function openInEditor(draftId: string): Promise<void> {
    try {
      await surfaceHost.pages.navigate("editor", { draftId });
    } catch (error) {
      toast.show(errorMessage(error, "เปิดตัวสร้างไม่สำเร็จ"), { tone: "error" });
    }
  }

  async function duplicateDraft(id: string): Promise<void> {
    try {
      const copied = normalizeDraft(await api.duplicateDraft(id));
      drafts = [copied, ...drafts];
      selectedId = copied.id;
      renderSummary();
      renderList();
      toast.show("ทำสำเนาดราฟต์แล้ว", { tone: "success" });
    } catch (error) {
      toast.show(errorMessage(error), { tone: "error" });
    }
  }

  async function deleteDraft(id: string): Promise<void> {
    const draft = drafts.find(item => item.id === id);
    if (!draft) return;
    const confirmed = await confirmDialog({
      title: "ลบดราฟต์นี้?",
      message: `“${draft.title || "การ์ดไม่มีหัวข้อ"}” จะถูกลบออกจากคลังถาวร กู้คืนไม่ได้`,
      confirmLabel: "ลบดราฟต์",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api.deleteDraft(id);
      drafts = drafts.filter(item => item.id !== id);
      if (selectedId === id) selectedId = drafts[0]?.id ?? "";
      renderSummary();
      renderList();
      toast.show("ลบดราฟต์แล้ว", { tone: "success" });
    } catch (error) {
      toast.show(errorMessage(error), { tone: "error" });
    }
  }

  $("lib-search").addEventListener("input", () => renderList());
  $("lib-filter-theme").addEventListener("change", () => renderList());
  $("lib-filter-template").addEventListener("change", () => renderList());
  $("lib-filter-aspect").addEventListener("change", () => renderList());
  $("lib-refresh").addEventListener("click", () => void loadAll());
  $("lib-new").addEventListener("click", () => void openInEditor(""));

  $("lib-list").addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const duplicate = target.closest("[data-lib-duplicate]") as HTMLElement | null;
    if (duplicate) {
      event.stopPropagation();
      void duplicateDraft(duplicate.dataset.libDuplicate ?? "");
      return;
    }
    const row = target.closest("[data-lib-open]") as HTMLElement | null;
    if (!row) return;
    selectedId = row.dataset.libOpen ?? "";
    renderList();
  });

  $("lib-list").addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = (event.target as HTMLElement).closest("[data-lib-open]") as HTMLElement | null;
    if (!row || (event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    selectedId = row.dataset.libOpen ?? "";
    renderList();
  });

  $("lib-state").addEventListener("click", async event => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-pp-backend-refresh]")) {
      void loadAll();
      return;
    }
    if (target.closest("[data-lib-new]")) {
      void openInEditor("");
      return;
    }
    if (target.closest("[data-lib-seed]")) {
      try {
        await api.seed();
        await loadAll();
        toast.show("เพิ่มข้อมูลตัวอย่างแล้ว", { tone: "success" });
      } catch (error) {
        toast.show(errorMessage(error), { tone: "error" });
      }
    }
  });

  $("lib-detail").addEventListener("click", event => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-lib-edit]")) {
      void openInEditor(selectedId);
      return;
    }
    const duplicate = target.closest("[data-lib-duplicate]") as HTMLElement | null;
    if (duplicate) {
      void duplicateDraft(duplicate.dataset.libDuplicate ?? "");
      return;
    }
    const remove = target.closest("[data-lib-delete]") as HTMLElement | null;
    if (remove) void deleteDraft(remove.dataset.libDelete ?? "");
  });

  window.addEventListener("ponpoko:fault-recheck", () => void loadAll());
  initSurfaceTooltips({ root: document.body });
  void loadAll();
});
