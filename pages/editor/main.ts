import { mountSurface } from "@ponpoko-app/surface-sdk";
import type { MountSurfaceContext, SurfaceClient } from "@ponpoko-app/surface-sdk";
import { createPonpokoLoader, createToastManager, errorMessage, escapeHtml, initSurfaceTooltips } from "@ponpoko-app/surface-sdk/ui";
import { bindImageLayersPanel, IMAGE_LAYERS_CSS, renderImageLayersPanelHtml } from "../../src/imageLayers";
import { createStudioApi } from "../../src/api";
import {
  activeSlides,
  addSlide,
  blankDraft,
  filterDrafts,
  formatTags,
  moveSlide,
  normalizeDraft,
  parseTags,
  removeSlide,
  slideCount,
  updateSlide,
} from "../../src/draftModel";
import { loadImageForCanvas, renderCardToCanvas } from "../../src/render";
import { duplicateTheme, findTheme, PRESET_THEMES, aspectOf } from "../../src/theme";
import { duplicateTemplate, normalizeTemplate } from "../../src/templates";
import type { BackendMethods, Draft, Template, Theme } from "../../src/types";
import { createExportDialog, createPresentDialog, createTemplateDialog, createThemeDialog, type StudioDeps } from "./dialogs";
import { renderDraftList, renderStageMeta, renderStateBox, renderSlideStrip, renderTemplateList, renderThemeList } from "./panels";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

void mountSurface(async ctx => {
  try {
    await runStudio(ctx);
  } catch (error) {
    const message = errorMessage(error, "เริ่มต้น Studio ไม่สำเร็จ");
    ctx.showBanner(message);
    const box = document.getElementById("library-state");
    if (box) box.innerHTML = `<div class="gcs-state" data-state="error" role="alert"><span>${escapeHtml(message)}</span></div>`;
  }
});

async function runStudio({ host, storage, layout, showBanner, clearBanner }: MountSurfaceContext): Promise<void> {
  const toast = createToastManager();
  const canvas = $<HTMLCanvasElement>("card-canvas");
  const dropZone = $("drop-zone");
  const stage = $("stage");
  const saveStatus = $("save-status");
  const libraryState = $("library-state");
  const imageLayersPanel = $("image-layers-panel");
  if (!document.getElementById("pp-img-layers-style")) {
    const style = document.createElement("style");
    style.id = "pp-img-layers-style";
    style.textContent = IMAGE_LAYERS_CSS;
    document.head.append(style);
  }
  const replaceKeepingScroll = (el: HTMLElement, html: string): void => {
    const ancestors: { node: HTMLElement; top: number }[] = [];
    let cur: HTMLElement | null = el;
    while (cur) {
      if (cur.scrollTop > 0) ancestors.push({ node: cur, top: cur.scrollTop });
      cur = cur.parentElement;
    }
    el.innerHTML = html;
    for (const item of ancestors) item.node.scrollTop = item.top;
  };
  const ready = (state: string) => {
    document.documentElement.dataset.ppReady = state;
  };

  if (!host) {
    ready("true");
    libraryState.innerHTML = renderStateBox("error", "เปิดอยู่นอก Ponpoko จึงยังต่อ backend ไม่ได้", "");
    saveStatus.textContent = "ออฟไลน์";
    return;
  }

  const surfaceHost = host as SurfaceClient<BackendMethods>;
  const api = createStudioApi(surfaceHost);

  let drafts: Draft[] = [];
  let customThemes: Theme[] = [];
  let templates: Template[] = [];
  let current: Draft = blankDraft();
  let slideIndex = 0;
  let image: HTMLImageElement | null = null;
  let backendState: "loading" | "ready" | "error" = "loading";
  let busySaving = false;
  let unsavedEdits = false;

  const themeOf = (id: string) => findTheme(id, customThemes);
  const allThemes = () => [...PRESET_THEMES, ...customThemes];
  const activeTemplate = () => templates.find(template => template.id === current.templateId) ?? null;

  function setSaveStatus(text: string, state: "idle" | "saving" | "saved" | "error"): void {
    saveStatus.textContent = text;
    saveStatus.dataset.state = state;
    saveStatus.title = text;
  }

  function markDirty(): void {
    unsavedEdits = true;
    if (backendState !== "ready") return;
    setSaveStatus("มีการแก้ไขที่ยังไม่บันทึก", "idle");
  }

  function setDraft(next: Draft, options: { dirty?: boolean } = {}): void {
    current = next;
    if (options.dirty !== false) markDirty();
    refreshInspectorFields();
    paintStage();
    renderStrip();
    renderSidebarList();
  }

  function activeSlidesSafe() {
    return activeSlides(current);
  }

  function clampSlideIndex(): void {
    const max = slideCount(current) - 1;
    slideIndex = Math.min(max, Math.max(0, slideIndex));
  }

  function paintStage(): void {
    clampSlideIndex();
    const aspect = aspectOf(current.aspect);
    const theme = themeOf(current.themeId);
    const template = activeTemplate();
    const stageRect = stage.getBoundingClientRect();
    const maxWidth = Math.max(240, Math.min(stageRect.width - 64, 760));
    const maxHeight = Math.max(220, Math.min(height(stage) - 110, 720));
    function height(element: HTMLElement): number {
      return element.clientHeight || 640;
    }
    const ratio = aspect.width / aspect.height;
    let drawWidth = maxWidth;
    let drawHeight = drawWidth / ratio;
    if (drawHeight > maxHeight) {
      drawHeight = maxHeight;
      drawWidth = drawHeight * ratio;
    }
    const scale = Math.max(0.2, Math.min(2, drawWidth / aspect.width));
    renderCardToCanvas(
      canvas,
      {
        draft: current,
        theme,
        template,
        slideIndex,
        slideTotal: current.mode === "carousel" ? current.slides.length : 1,
        scale,
        width: aspect.width,
        height: aspect.height,
        onImageReady: () => paintStage(),
      },
      image,
    );
    canvas.style.width = `${Math.round(aspect.width * scale)}px`;
    canvas.style.height = `${Math.round(aspect.height * scale)}px`;
    $("stage-dimensions").textContent = `${aspect.width} × ${aspect.height}`;
    $("stage-counter").textContent = current.mode === "carousel" ? `${slideIndex + 1} / ${current.slides.length}` : "1 / 1";
    const meta = document.querySelector(".gcs-stage-meta span:first-child");
    if (meta) meta.textContent = renderStageMeta(current, 1).replace(/<[^>]+>/g, "");
  }

  function renderStrip(): void {
    const strip = $("slide-strip");
    const isCarousel = current.mode === "carousel";
    strip.hidden = !isCarousel;
    if (!isCarousel) return;
    $("slide-list").innerHTML = renderSlideStrip(current, slideIndex);
  }

  function refreshInspectorFields(): void {
    const slide = activeSlidesSafe()[Math.min(slideIndex, activeSlidesSafe().length - 1)] ?? current.slides[0];
    const title = $<HTMLTextAreaElement>("field-title");
    const subtitle = $<HTMLTextAreaElement>("field-subtitle");
    const tags = $<HTMLInputElement>("field-tags");
    const caption = $<HTMLTextAreaElement>("field-caption");
    if (title.value !== (slide?.title ?? "")) title.value = slide?.title ?? "";
    if (subtitle.value !== (slide?.subtitle ?? "")) subtitle.value = slide?.subtitle ?? "";
    if (tags.value !== formatTags(current.tags)) tags.value = formatTags(current.tags);
    if (caption.value !== current.caption) caption.value = current.caption;
    $("image-state").textContent = current.imageDataUrl ? "มีภาพประกอบแล้ว" : "ยังไม่ได้ใส่ภาพประกอบ";
    document.querySelectorAll<HTMLButtonElement>("#mode-switch button").forEach(button => {
      button.setAttribute("aria-pressed", button.dataset.mode === current.mode ? "true" : "false");
    });
    document.querySelectorAll<HTMLButtonElement>("#aspect-switch button").forEach(button => {
      button.setAttribute("aria-pressed", button.dataset.aspect === current.aspect ? "true" : "false");
    });
  }

  function renderSidebarList(): void {
    const query = $<HTMLInputElement>("draft-search").value;
    const themeFilter = $<HTMLSelectElement>("draft-filter-theme").value;
    const aspectFilter = $<HTMLSelectElement>("draft-filter-aspect").value;
    const filtered = filterDrafts(drafts, { query, themeId: themeFilter, templateId: "all", aspect: aspectFilter });
    if (backendState === "loading") {
      libraryState.innerHTML = `<div class="gcs-state">${createPonpokoLoader({ size: 22, compact: true }).outerHTML}<span>กำลังโหลดคลังดราฟต์…</span></div>`;
      $("draft-list").innerHTML = "";
      return;
    }
    if (backendState === "error") return;
    if (!drafts.length) {
      libraryState.innerHTML = `<div class="gcs-empty">
        <strong>ยังไม่มีดราฟต์</strong>
        <span>เริ่มจากการ์ดใหม่ หรือเพิ่มข้อมูลตัวอย่างเพื่อดูวิธีใช้งาน</span>
        <button class="pp-button" type="button" data-seed-sample>เพิ่มข้อมูลตัวอย่าง</button>
      </div>`;
      $("draft-list").innerHTML = "";
      return;
    }
    if (!filtered.length) {
      libraryState.innerHTML = `<div class="gcs-empty"><span>ไม่พบดราฟต์ที่ตรงกับตัวกรอง</span></div>`;
      $("draft-list").innerHTML = "";
      return;
    }
    libraryState.innerHTML = "";
    $("draft-list").innerHTML = renderDraftList(filtered, current.id, themeOf);
    paintThumbnails();
  }

  function paintThumbnails(): void {
    document.querySelectorAll<HTMLCanvasElement>("[data-thumb-draft]").forEach(target => {
      const draft = drafts.find(item => item.id === target.dataset.thumbDraft);
      if (!draft) return;
      const aspect = aspectOf(draft.aspect);
      drawThumb(target, draft, aspect.width, aspect.height);
    });
  }

  async function drawThumb(target: HTMLCanvasElement, draft: Draft, width: number, height: number): Promise<void> {
    const theme = themeOf(draft.themeId);
    const template = templates.find(item => item.id === draft.templateId) ?? null;
    try {
      renderCardToCanvas(target, {
        draft,
        theme,
        template,
        slideIndex: 0,
        slideTotal: draft.mode === "carousel" ? draft.slides.length : 1,
        scale: 80 / width,
        width,
        height,
      });
    } catch {
      return;
    }
  }

  function renderThemes(): void {
    replaceKeepingScroll($("theme-list"), renderThemeList(allThemes(), current.themeId));
  }

  function renderTemplates(): void {
    replaceKeepingScroll($("template-list"), renderTemplateList(templates, current.templateId));
  }

  function renderImageLayers(): void {
    replaceKeepingScroll(imageLayersPanel, renderImageLayersPanelHtml(current.imageLayers));
  }

  function renderStatusBar(): void {
    const aspect = aspectOf(current.aspect);
    $("status-left").textContent = `${themeOf(current.themeId).name} · ${activeTemplate()?.name ?? "ไม่มีเทมเพลต"} · ${aspect.label}`;
    $("status-right").textContent = `${drafts.length} ดราฟต์ · ${templates.length} เทมเพลต`;
  }

  function refreshAll(): void {
    renderThemes();
    renderTemplates();
    renderImageLayers();
    refreshInspectorFields();
    renderStrip();
    renderSidebarList();
    paintStage();
    renderStatusBar();
  }

  function fillThemeFilter(): void {
    const select = $<HTMLSelectElement>("draft-filter-theme");
    const previous = select.value || "all";
    select.innerHTML = `<option value="all">ทุกธีม</option>${allThemes()
      .map(theme => `<option value="${escapeHtml(theme.id)}">${escapeHtml(theme.name)}</option>`)
      .join("")}`;
    select.value = Array.from(select.options).some(option => option.value === previous) ? previous : "all";
  }

  function applyLoaded(draftList: Draft[], themes: Theme[], templateList: Template[]): void {
    drafts = draftList.map(item => normalizeDraft(item));
    customThemes = themes.filter(theme => !theme.isPreset);
    templates = templateList.map(item => normalizeTemplate(item));
    backendState = "ready";
  }

  async function refreshFromBackend(): Promise<void> {
    if (busySaving) return;
    try {
      const [status, draftList, themes, templateList] = await Promise.all([
        api.status(),
        api.listDrafts(),
        api.listThemes(),
        api.listTemplates(),
      ]);
      const previousDraft = current;
      applyLoaded(draftList, themes, templateList);
      clearBanner();
      fillThemeFilter();
      if (unsavedEdits) {
        current = normalizeDraft(previousDraft);
        refreshAll();
        setSaveStatus("มีการแก้ไขที่ยังไม่บันทึก", "idle");
        return;
      }
      const contextDraftId = await readContextDraftId();
      const existing = drafts.find(item => item.id === (contextDraftId || current.id));
      if (existing) {
        current = normalizeDraft(existing);
        slideIndex = 0;
        image = await loadImageForCanvas(current.imageDataUrl);
      }
      refreshAll();
      setSaveStatus(`พร้อมแก้ไข · ${status.counts.drafts} ดราฟต์`, "idle");
    } catch {
      /* keep the current state; the explicit refresh button reports backend errors */
    }
  }

  async function loadAll(showLoader = true): Promise<void> {
    if (showLoader) {
      backendState = "loading";
      renderSidebarList();
    }
    try {
      const [status, draftList, themes, templateList] = await Promise.all([
        api.status(),
        api.listDrafts(),
        api.listThemes(),
        api.listTemplates(),
      ]);
      applyLoaded(draftList, themes, templateList);
      clearBanner();
      fillThemeFilter();
      const contextDraftId = await readContextDraftId();
      const existing = drafts.find(item => item.id === (contextDraftId || current.id));
      if (existing) {
        current = normalizeDraft(existing);
      } else if (!drafts.some(item => item.id === current.id)) {
        current = normalizeDraft(existing ?? blankDraft());
        if (drafts.length) current = normalizeDraft(drafts[0]);
      }
      slideIndex = 0;
      image = await loadImageForCanvas(current.imageDataUrl);
      refreshAll();
      setSaveStatus(`พร้อมแก้ไข · ${status.counts.drafts} ดราฟต์`, "idle");
      ready("true");
    } catch (error) {
      backendState = "error";
      const message = `โหลดข้อมูลจาก backend ไม่สำเร็จ: ${errorMessage(error)}`;
      libraryState.innerHTML = renderStateBox("error", message, "");
      setSaveStatus("backend ใช้งานไม่ได้", "error");
      showBanner(message);
      ready("true");
    }
  }

  async function readContextDraftId(): Promise<string | null> {
    try {
      const context = await surfaceHost.pages.getContext();
      const params = (context as { params?: Record<string, unknown>; handoff?: Record<string, unknown> }).params
        ?? (context as { params?: Record<string, unknown> }).params
        ?? {};
      const handoff = (context as { handoff?: Record<string, unknown> }).handoff ?? {};
      const value = (params.draftId ?? handoff.draftId ?? (context as Record<string, unknown>).draftId) as string | undefined;
      return typeof value === "string" && value ? value : null;
    } catch {
      return null;
    }
  }

  async function persistDraft(): Promise<void> {
    if (busySaving) return;
    busySaving = true;
    setSaveStatus("กำลังบันทึก…", "saving");
    const payload: Draft = { ...current, updatedAt: new Date().toISOString() };
    try {
      const saved = await api.saveDraft(payload);
      current = normalizeDraft(saved);
      unsavedEdits = false;
      drafts = [current, ...drafts.filter(item => item.id !== current.id)];
      refreshAll();
      setSaveStatus(`บันทึกแล้ว · ${new Date(saved.updatedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`, "saved");
      toast.show("บันทึกดราฟต์แล้ว", { tone: "success" });
    } catch (error) {
      const message = errorMessage(error);
      setSaveStatus("บันทึกไม่สำเร็จ", "error");
      toast.show(`บันทึกไม่สำเร็จ: ${message}`, { tone: "error" });
    } finally {
      busySaving = false;
    }
  }

  async function seedSamples(): Promise<void> {
    try {
      const data = await api.seed();
      drafts = data.drafts.map(item => normalizeDraft(item));
      customThemes = data.themes.filter(theme => !theme.isPreset);
      templates = data.templates.map(item => normalizeTemplate(item));
      if (drafts.length) current = normalizeDraft(drafts[0]);
      image = await loadImageForCanvas(current.imageDataUrl);
      backendState = "ready";
      unsavedEdits = false;
      fillThemeFilter();
      refreshAll();
      setSaveStatus("เพิ่มข้อมูลตัวอย่างแล้ว", "saved");
      toast.show("เพิ่มข้อมูลตัวอย่างแล้ว", { tone: "success" });
    } catch (error) {
      toast.show(errorMessage(error), { tone: "error" });
    }
  }

  const deps: StudioDeps = {
    api: {
      saveTheme: api.saveTheme,
      deleteTheme: api.deleteTheme,
      saveTemplate: api.saveTemplate,
      deleteTemplate: api.deleteTemplate,
      duplicateTemplate: api.duplicateTemplate,
      saveExport: api.saveExport,
      saveExportFolder: api.saveExportFolder,
    },
    host: surfaceHost,
    getDraft: () => current,
    getCustomThemes: () => customThemes,
    getTemplates: () => templates,
    setCustomThemes: next => {
      customThemes = next;
      fillThemeFilter();
      renderThemes();
      paintStage();
      renderStatusBar();
      renderSidebarList();
    },
    setTemplates: next => {
      templates = next;
      renderTemplates();
      paintStage();
      renderStatusBar();
    },
    setDraft: next => setDraft(next),
    paintInto: (target, draft, theme, template, index, maxWidth, maxHeight) => {
      const aspect = aspectOf(draft.aspect);
      const ratio = aspect.width / aspect.height;
      let drawWidth = maxWidth;
      let drawHeight = drawWidth / ratio;
      if (drawHeight > maxHeight) {
        drawHeight = maxHeight;
        drawWidth = drawHeight * ratio;
      }
      const scale = Math.max(0.1, drawWidth / aspect.width);
      renderCardToCanvas(
        target,
        {
          draft,
          theme,
          template,
          slideIndex: index,
          slideTotal: draft.mode === "carousel" ? draft.slides.length : 1,
          scale,
          width: aspect.width,
          height: aspect.height,
        },
        draft.id === current.id ? image : null,
      );
      target.style.width = `${Math.round(drawWidth)}px`;
      target.style.height = `${Math.round(drawHeight)}px`;
    },
    renderCanvasToDataUrl: async (draft, theme, template, index, total, scale) => {
      const aspect = aspectOf(draft.aspect);
      const offscreen = document.createElement("canvas");
      const loaded = draft.id === current.id ? image : await loadImageForCanvas(draft.imageDataUrl);
      renderCardToCanvas(
        offscreen,
        {
          draft,
          theme,
          template,
          slideIndex: index,
          slideTotal: total,
          scale,
          width: aspect.width,
          height: aspect.height,
        },
        loaded,
      );
      return offscreen.toDataURL("image/png");
    },
    toast: (message, tone) => toast.show(message, { tone: tone ?? "info" }),
    errorMessage: error => errorMessage(error, "เกิดข้อผิดพลาด"),
    getSlideIndex: () => slideIndex,
    setSlideIndex: index => {
      slideIndex = index;
      refreshInspectorFields();
      paintStage();
      renderStrip();
    },
  };

  const themeDialog = createThemeDialog(deps);
  const templateDialog = createTemplateDialog(deps);
  const exportDialog = createExportDialog(deps);
  const presentDialog = createPresentDialog(deps);

  function openPresent(): void {
    presentDialog.open();
  }

  const narrowQuery = window.matchMedia("(max-width: 1040px)");
  if (narrowQuery.matches) {
    layout.toggleSidebar(true);
    layout.toggleInspector(true);
  }

  $("mode-switch").addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest("[data-mode]") as HTMLElement | null;
    if (!target) return;
    const mode = target.dataset.mode === "carousel" ? "carousel" : "single";
    if (mode === current.mode) return;
    let next: Draft = { ...current, mode };
    if (mode === "single") {
      slideIndex = 0;
    }
    next = normalizeDraft(next);
    setDraft(next);
    renderStrip();
    paintStage();
  });

  $("aspect-switch").addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest("[data-aspect]") as HTMLElement | null;
    if (!target) return;
    const aspectId = target.dataset.aspect as Draft["aspect"];
    if (!aspectId || aspectId === current.aspect) return;
    setDraft({ ...current, aspect: aspectId });
    renderStatusBar();
  });

  $("btn-save").addEventListener("click", () => void persistDraft());

  $("btn-new-draft").addEventListener("click", () => {
    current = blankDraft();
    slideIndex = 0;
    image = null;
    setSaveStatus("การ์ดใหม่ ยังไม่บันทึก", "idle");
    refreshAll();
  });

  $("btn-present").addEventListener("click", openPresent);

  $("btn-export").addEventListener("click", () => exportDialog.open());

  $("btn-library").addEventListener("click", () => {
    void surfaceHost.pages.navigate("library", { draftId: current.id }).catch(error => {
      toast.show(errorMessage(error, "เปิดคลังดราฟต์ไม่สำเร็จ"), { tone: "error" });
    });
  });

  $("btn-open-theme").addEventListener("click", () => themeDialog.open());
  $("btn-open-template").addEventListener("click", () => templateDialog.open());

  $("btn-add-slide").addEventListener("click", () => {
    const next = normalizeDraft(addSlide(current));
    slideIndex = next.slides.length - 1;
    setDraft(next);
  });

  $("draft-search").addEventListener("input", () => renderSidebarList());
  $("draft-filter-theme").addEventListener("change", () => renderSidebarList());
  $("draft-filter-aspect").addEventListener("change", () => renderSidebarList());

  $("draft-list").addEventListener("click", async event => {
    const target = event.target as HTMLElement;
    const duplicate = target.closest("[data-draft-duplicate]") as HTMLElement | null;
    if (duplicate) {
      event.stopPropagation();
      try {
        const copied = await api.duplicateDraft(duplicate.dataset.draftDuplicate ?? "");
        drafts = [normalizeDraft(copied), ...drafts];
        renderSidebarList();
        toast.show("ทำสำเนาดราฟต์แล้ว", { tone: "success" });
      } catch (error) {
        toast.show(errorMessage(error), { tone: "error" });
      }
      return;
    }
    const row = target.closest("[data-draft-open]") as HTMLElement | null;
    if (!row) return;
    const picked = drafts.find(item => item.id === row.dataset.draftOpen);
    if (!picked) return;
    current = normalizeDraft(picked);
    slideIndex = 0;
    image = await loadImageForCanvas(current.imageDataUrl);
    setSaveStatus("เปิดดราฟต์แล้ว", "idle");
    refreshAll();
  });

  $("draft-list").addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    const row = (event.target as HTMLElement).closest("[data-draft-open]") as HTMLElement | null;
    if (row) row.click();
  });

  libraryState.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-seed-sample]")) void seedSamples();
    if (target.closest("[data-pp-backend-refresh]")) void loadAll();
  });

  document.addEventListener("click", event => {
    if ((event.target as HTMLElement).closest("#btn-refresh-drafts")) void loadAll();
  });

  $("slide-list").addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const moveButton = target.closest("[data-slide-move]") as HTMLElement | null;
    if (moveButton) {
      event.stopPropagation();
      const direction = Number(moveButton.dataset.direction) === -1 ? -1 : 1;
      const slideId = moveButton.dataset.slideMove ?? "";
      const movedFrom = current.slides.findIndex(slide => slide.id === slideId);
      const next = normalizeDraft(moveSlide(current, slideId, direction));
      if (next === current) return;
      if (slideIndex === movedFrom) slideIndex = movedFrom + direction;
      else if (slideIndex === movedFrom + direction) slideIndex = movedFrom;
      setDraft(next);
      return;
    }
    const removeButton = target.closest("[data-slide-remove]") as HTMLElement | null;
    if (removeButton) {
      event.stopPropagation();
      const next = normalizeDraft(removeSlide(current, removeButton.dataset.slideRemove ?? ""));
      if (next.slides.length === current.slides.length) return;
      slideIndex = Math.min(slideIndex, next.slides.length - 1);
      setDraft(next);
      return;
    }
    const row = target.closest("[data-slide-open]") as HTMLElement | null;
    if (!row) return;
    const index = current.slides.findIndex(slide => slide.id === row.dataset.slideOpen);
    if (index < 0) return;
    slideIndex = index;
    refreshInspectorFields();
    paintStage();
    renderStrip();
  });

  $("theme-list").addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest("[data-theme-pick]") as HTMLElement | null;
    if (!target) return;
    setDraft({ ...current, themeId: target.dataset.themePick ?? current.themeId });
    renderThemes();
    renderStatusBar();
  });

  $("template-list").addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest("[data-template-pick]") as HTMLElement | null;
    if (!target) return;
    setDraft({ ...current, templateId: target.dataset.templatePick ?? "" });
    renderTemplates();
    renderStatusBar();
  });

  $("template-list").addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    const target = (event.target as HTMLElement).closest("[data-template-pick]") as HTMLElement | null;
    if (!target) return;
    setDraft({ ...current, templateId: target.dataset.templatePick ?? "" });
    renderTemplates();
    renderStatusBar();
  });

  function currentSlideId(): string {
    const slides = activeSlidesSafe();
    return (slides[Math.min(slideIndex, slides.length - 1)] ?? current.slides[0]).id;
  }

  $<HTMLTextAreaElement>("field-title").addEventListener("input", event => {
    const value = (event.target as HTMLTextAreaElement).value;
    const base: Draft = { ...current, slides: current.slides.length ? current.slides : blankDraft().slides };
    const updated = updateSlide(base, currentSlideId(), { title: value });
    const next: Draft = { ...updated, title: updated.slides[0]?.title ?? value };
    current = next;
    markDirty();
    paintStage();
    renderStrip();
    renderSidebarList();
    renderStatusBar();
  });

  $<HTMLTextAreaElement>("field-subtitle").addEventListener("input", event => {
    const value = (event.target as HTMLTextAreaElement).value;
    const base: Draft = { ...current, slides: current.slides.length ? current.slides : blankDraft().slides };
    const updated = updateSlide(base, currentSlideId(), { subtitle: value });
    const next: Draft = { ...updated, subtitle: updated.slides[0]?.subtitle ?? value };
    current = next;
    markDirty();
    paintStage();
    renderStrip();
    renderSidebarList();
  });

  $<HTMLInputElement>("field-tags").addEventListener("input", event => {
    current = { ...current, tags: parseTags((event.target as HTMLInputElement).value) };
    markDirty();
    paintStage();
    renderSidebarList();
  });

  $<HTMLTextAreaElement>("field-caption").addEventListener("input", event => {
    current = { ...current, caption: (event.target as HTMLTextAreaElement).value };
    markDirty();
    renderSidebarList();
  });

  async function applyPickedImage(path: string | null | undefined): Promise<void> {
    if (!path) return;
    try {
      const result = await api.readImage(path);
      current = { ...current, imageDataUrl: result.dataUrl };
      image = await loadImageForCanvas(result.dataUrl);
      markDirty();
      refreshInspectorFields();
      paintStage();
      renderSidebarList();
      toast.show(`ใส่ภาพประกอบ ${result.name} แล้ว`, { tone: "success" });
    } catch (error) {
      toast.show(errorMessage(error, "อ่านไฟล์ภาพไม่สำเร็จ"), { tone: "error" });
    }
  }

  $("btn-pick-image").addEventListener("click", async () => {
    try {
      const picked = await surfaceHost.pickFile({ title: "เลือกรูปภาพประกอบ (PNG, JPG, WebP)" });
      if (picked.canceled || !picked.path) return;
      await applyPickedImage(picked.path);
    } catch (error) {
      toast.show(errorMessage(error, "เปิดหน้าต่างเลือกไฟล์ไม่สำเร็จ"), { tone: "error" });
    }
  });

  $("btn-clear-image").addEventListener("click", () => {
    current = { ...current, imageDataUrl: "" };
    image = null;
    markDirty();
    refreshInspectorFields();
    paintStage();
    renderSidebarList();
  });

  dropZone.addEventListener("dragover", event => {
    event.preventDefault();
    dropZone.dataset.dropActive = "true";
  });
  dropZone.addEventListener("dragleave", () => {
    dropZone.dataset.dropActive = "false";
  });
  dropZone.addEventListener("drop", event => {
    event.preventDefault();
    dropZone.dataset.dropActive = "false";
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast.show("วางได้เฉพาะไฟล์ภาพ PNG, JPG หรือ WebP", { tone: "warning" });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? "");
      current = { ...current, imageDataUrl: dataUrl };
      image = await loadImageForCanvas(dataUrl);
      markDirty();
      refreshInspectorFields();
      paintStage();
      renderSidebarList();
      toast.show(`ใส่ภาพประกอบ ${file.name} แล้ว`, { tone: "success" });
    };
    reader.onerror = () => toast.show("อ่านไฟล์ภาพที่วางไม่สำเร็จ", { tone: "error" });
    reader.readAsDataURL(file);
  });

  window.addEventListener("ponpoko:fault-recheck", () => void loadAll());
  window.addEventListener("resize", () => paintStage());
  window.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void persistDraft();
    }
  });

  surfaceHost.pages.onContextChange(() => {
    void refreshFromBackend();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshFromBackend();
  });
  window.addEventListener("focus", () => void refreshFromBackend());

  surfaceHost.pages.onHandoff(handoff => {
    const draftId = (handoff?.params as Record<string, unknown> | undefined)?.draftId;
    void (async () => {
      await refreshFromBackend();
      if (typeof draftId !== "string" || !draftId) return;
      const found = drafts.find(item => item.id === draftId);
      if (!found) return;
      current = normalizeDraft(found);
      slideIndex = 0;
      image = await loadImageForCanvas(current.imageDataUrl);
      refreshAll();
    })();
  });

  presentDialog.wire();
  bindImageLayersPanel(imageLayersPanel, {
    getLayers: () => current.imageLayers ?? {},
    onChange: (next, rerenderPanel) => {
      current = { ...current, imageLayers: next };
      markDirty();
      if (rerenderPanel) renderImageLayers();
      paintStage();
      renderSidebarList();
    },
    onError: message => toast.show(message, { tone: "error" }),
  });
  initSurfaceTooltips({ root: document.body });
  setSaveStatus("กำลังโหลด…", "saving");
  void loadAll().then(() => storage.set("lastDraftId", current.id).catch(() => undefined));
}
