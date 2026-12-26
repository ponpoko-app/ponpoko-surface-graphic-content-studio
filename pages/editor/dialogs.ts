import type { SurfaceClient } from "@ponpoko-app/surface-sdk";
import { confirmDialog, escapeHtml, openDialog, ponpokoLoaderHtml, setButtonBusy } from "@ponpoko-app/surface-sdk/ui";
import { activeSlides, suggestFilename } from "../../src/draftModel";
import {
  FRAME_KINDS,
  GRADIENT_DIRECTIONS,
  WATERMARK_POSITIONS,
  blankTemplate,
  describeTemplate,
  duplicateTemplate,
} from "../../src/templates";
import { aspectOf, blankTheme, cloneAsCustom, findTheme, normalizeHex, PRESET_THEMES } from "../../src/theme";
import type { BackendMethods, Draft, FrameKind, GradientDirection, Template, Theme, WatermarkPosition } from "../../src/types";

export interface StudioDeps {
  api: {
    saveTheme(theme: Theme): Promise<Theme>;
    deleteTheme(id: string): Promise<void>;
    saveTemplate(template: Template): Promise<Template>;
    deleteTemplate(id: string): Promise<void>;
    duplicateTemplate(id: string): Promise<Template>;
    saveExport(path: string, dataUrl: string): Promise<{ path: string; bytes: number; fallback: boolean }>;
    saveExportFolder(dir: string, files: { name: string; dataUrl: string }[]): Promise<{ dir: string; files: { name: string; path: string; bytes: number }[] }>;
  };
  host: SurfaceClient<BackendMethods>;
  getDraft(): Draft;
  getCustomThemes(): Theme[];
  getTemplates(): Template[];
  setCustomThemes(themes: Theme[]): void;
  setTemplates(templates: Template[]): void;
  setDraft(next: Draft): void;
  paintInto(canvas: HTMLCanvasElement, draft: Draft, theme: Theme, template: Template | null, slideIndex: number, maxWidth: number, maxHeight: number): void;
  renderCanvasToDataUrl(draft: Draft, theme: Theme, template: Template | null, slideIndex: number, slideTotal: number, scale: number): Promise<string>;
  toast(message: string, tone?: "info" | "success" | "error" | "warning"): void;
  errorMessage(error: unknown): string;
  getSlideIndex(): number;
  setSlideIndex(index: number): void;
}

function aspectRatioStyle(width: number, height: number): string {
  return `aspect-ratio: ${width} / ${height};`;
}

function colorField(id: string, label: string, value: string): string {
  const hex = normalizeHex(value, "#000000");
  return `<div class="pp-field">
    <label for="${id}">${escapeHtml(label)}</label>
    <div class="gcs-color-row">
      <input type="color" id="${id}" data-color-input="${id}" value="${hex}" aria-label="${escapeHtml(label)}">
      <input class="pp-input" type="text" data-color-text="${id}" value="${hex}" spellcheck="false" aria-label="${escapeHtml(label)} ค่า hex">
    </div>
  </div>`;
}

function rangeField(id: string, label: string, value: number, min: number, max: number, suffix: string): string {
  return `<div class="pp-field">
    <label for="${id}">${escapeHtml(label)}</label>
    <div class="gcs-range-row">
      <input type="range" id="${id}" data-range-input min="${min}" max="${max}" value="${value}">
      <span class="gcs-range-value" data-range-value="${id}">${value}${escapeHtml(suffix)}</span>
    </div>
  </div>`;
}

function checkField(id: string, label: string, checked: boolean): string {
  return `<label class="gcs-check" for="${id}">
    <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
    <span>${escapeHtml(label)}</span>
  </label>`;
}

export function createThemeDialog(deps: StudioDeps) {
  const dialog = document.getElementById("dlg-theme") as HTMLDialogElement;
  const side = document.getElementById("tb-presets") as HTMLElement;
  const form = document.getElementById("tb-form") as HTMLElement;
  const actions = document.getElementById("tb-actions") as HTMLElement;
  let editing: Theme = blankTheme();
  let saving = false;

  function renderSide(): void {
    const all = [...PRESET_THEMES, ...deps.getCustomThemes()];
    side.innerHTML = `<h3 class="pp-section-header">Preset</h3>${all
      .map(theme => {
        const selected = theme.id === editing.id;
        return `<button class="gcs-row" type="button" data-tb-pick="${escapeHtml(theme.id)}" data-selected="${selected ? "true" : "false"}">
          <span class="gcs-swatch-preview" style="background:${escapeHtml(theme.bg)};--swatch-accent:${escapeHtml(theme.accent)}"></span>
          <span class="gcs-row-main"><span class="gcs-row-title">${escapeHtml(theme.name)}</span><span class="gcs-row-sub">${theme.isPreset ? "Preset" : "ของฉัน"}</span></span>
        </button>`;
      })
      .join("")}`;
  }

  function renderForm(): void {
    const isPreset = editing.isPreset;
    form.innerHTML = `
      <div class="pp-field">
        <label for="tb-name">ชื่อธีม</label>
        <input class="pp-input" id="tb-name" type="text" value="${escapeHtml(editing.name)}" autocomplete="off">
      </div>
      <div class="gcs-form-grid">
        ${colorField("tb-bg", "สีพื้นหลัง", editing.bg)}
        ${colorField("tb-card", "สีการ์ด", editing.card)}
        ${colorField("tb-text", "สีตัวอักษร", editing.text)}
        ${colorField("tb-muted", "สีรอง", editing.muted)}
        ${colorField("tb-accent", "สี accent", editing.accent)}
        <div class="pp-field">
          <label for="tb-gradient">ทิศทาง gradient</label>
          <select class="pp-input" id="tb-gradient">
            ${GRADIENT_DIRECTIONS.map(option => `<option value="${option.id}" ${option.id === editing.gradientDir ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}
          </select>
        </div>
      </div>
      ${isPreset ? `<p class="pp-status">Preset อ่านได้อย่างเดียว กดบันทึกเพื่อสร้างธีมของฉันจาก preset นี้</p>` : ""}
      <div class="gcs-preview-frame"><canvas id="tb-preview" width="480" height="300"></canvas></div>`;
    renderPreview();
  }

  function renderPreview(): void {
    const canvas = document.getElementById("tb-preview") as HTMLCanvasElement | null;
    if (!canvas) return;
    const draft = deps.getDraft();
    const template = deps.getTemplates().find(item => item.id === draft.templateId) ?? null;
    deps.paintInto(canvas, draft, editing, template, deps.getSlideIndex(), 460, 240);
  }

  function renderActions(): void {
    const deletable = !editing.isPreset && deps.getCustomThemes().some(theme => theme.id === editing.id);
    actions.innerHTML = `
      <button class="pp-button" type="button" data-tb-new>สร้างธีมใหม่</button>
      ${deletable ? `<button class="pp-button" type="button" data-tb-delete data-variant="danger">ลบธีม</button>` : ""}
      <button class="pp-button" type="button" data-variant="primary" data-tb-save>${editing.isPreset ? "บันทึกเป็นธีมของฉัน" : "บันทึกธีม"}</button>`;
  }

  function renderAll(): void {
    renderSide();
    renderForm();
    renderActions();
  }

  function readForm(): Theme {
    const value = (id: string, fallback: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? fallback;
    const name = value("tb-name", editing.name).trim() || editing.name;
    const base: Theme = {
      ...editing,
      name,
      bg: normalizeHex(value("tb-bg", editing.bg), editing.bg),
      card: normalizeHex(value("tb-card", editing.card), editing.card),
      text: normalizeHex(value("tb-text", editing.text), editing.text),
      muted: normalizeHex(value("tb-muted", editing.muted), editing.muted),
      accent: normalizeHex(value("tb-accent", editing.accent), editing.accent),
      gradientDir: value("tb-gradient", editing.gradientDir) as GradientDirection,
    };
    if (editing.isPreset) {
      const draftName = name === editing.name ? `${editing.name} ของฉัน` : name;
      return { ...cloneAsCustom(base), name: draftName };
    }
    return base;
  }

  function applyToDraft(theme: Theme): void {
    const draft = deps.getDraft();
    deps.setDraft({ ...draft, themeId: theme.id });
  }

  function wire(): void {
    side.addEventListener("click", event => {
      const target = (event.target as HTMLElement).closest("[data-tb-pick]") as HTMLElement | null;
      if (!target) return;
      const id = target.dataset.tbPick ?? "";
      editing = findTheme(id, deps.getCustomThemes());
      renderAll();
    });

    form.addEventListener("input", event => {
      const target = event.target as HTMLInputElement;
      if (target.dataset.colorInput) {
        const text = document.querySelector(`[data-color-text="${target.dataset.colorInput}"]`) as HTMLInputElement | null;
        if (text) text.value = normalizeHex(target.value, text.value);
      }
      if (target.dataset.colorText) {
        const normalized = normalizeHex(target.value, "");
        if (normalized) {
          const picker = document.querySelector(`[data-color-input="${target.dataset.colorText}"]`) as HTMLInputElement | null;
          if (picker) picker.value = normalized;
        }
      }
      if (target.dataset.rangeInput) {
        const label = document.querySelector(`[data-range-input]`) as HTMLInputElement | null;
        if (label && target === label) {
          const badge = document.querySelector("[data-range-value]");
          if (badge) badge.textContent = target.value;
        }
      }
      const next = { ...editing };
      if (target.id === "tb-name") next.name = target.value;
      if (target.id === "tb-bg") next.bg = normalizeHex(target.value, next.bg);
      if (target.id === "tb-card") next.card = normalizeHex(target.value, next.card);
      if (target.id === "tb-text") next.text = normalizeHex(target.value, next.text);
      if (target.id === "tb-muted") next.muted = normalizeHex(target.value, next.muted);
      if (target.id === "tb-accent") next.accent = normalizeHex(target.value, next.accent);
      const normalized = normalizeHex(target.value, "");
      if (target.dataset.colorText && normalized) {
        const key = target.dataset.colorText.replace("tb-", "");
        if (key === "bg" || key === "card" || key === "text" || key === "muted" || key === "accent") next[key] = normalized;
      }
      editing = next;
      renderPreview();
    });

    form.addEventListener("change", event => {
      const target = event.target as HTMLInputElement | HTMLSelectElement;
      if (target.id === "tb-gradient") {
        editing = { ...editing, gradientDir: target.value as GradientDirection };
        renderPreview();
      }
    });

    actions.addEventListener("click", async event => {
      const target = event.target as HTMLElement;
      if (target.closest("[data-tb-new]")) {
        editing = blankTheme();
        renderAll();
        return;
      }
      if (target.closest("[data-tb-delete]")) {
        const confirmed = await confirmDialog({
          title: "ลบธีมนี้?",
          message: `ธีม “${editing.name}” จะถูกลบออกจากคลังธีม การ์ดที่ใช้ธีมนี้จะกลับไปใช้ Daylight`,
          confirmLabel: "ลบธีม",
          danger: true,
        });
        if (!confirmed) return;
        try {
          await deps.api.deleteTheme(editing.id);
          const remaining = deps.getCustomThemes().filter(theme => theme.id !== editing.id);
          deps.setCustomThemes(remaining);
          const draft = deps.getDraft();
          if (draft.themeId === editing.id) deps.setDraft({ ...draft, themeId: "preset-daylight" });
          editing = blankTheme();
          renderAll();
          deps.toast("ลบธีมแล้ว", "success");
        } catch (error) {
          deps.toast(deps.errorMessage(error), "error");
        }
        return;
      }
      const saveButton = target.closest("[data-tb-save]") as HTMLButtonElement | null;
      if (saveButton) {
        if (saving) return;
        saving = true;
        setButtonBusy(saveButton, true, "บันทึกธีม", "กำลังบันทึก…");
        try {
          const payload = readForm();
          const saved = await deps.api.saveTheme(payload);
          const custom = deps.getCustomThemes();
          const next = custom.some(theme => theme.id === saved.id)
            ? custom.map(theme => (theme.id === saved.id ? saved : theme))
            : [...custom, saved];
          deps.setCustomThemes(next);
          editing = saved;
          applyToDraft(saved);
          renderAll();
          deps.toast(`บันทึกธีม “${saved.name}” แล้ว`, "success");
        } catch (error) {
          deps.toast(deps.errorMessage(error), "error");
        } finally {
          saving = false;
          setButtonBusy(saveButton, false, "บันทึกธีม", "กำลังบันทึก…");
        }
      }
    });
  }

  wire();

  return {
    open(themeId?: string) {
      editing = findTheme(themeId ?? deps.getDraft().themeId, deps.getCustomThemes());
      renderAll();
      openDialog(dialog);
    },
  };
}

export function createTemplateDialog(deps: StudioDeps) {
  const dialog = document.getElementById("dlg-template") as HTMLDialogElement;
  const side = document.getElementById("ts-list") as HTMLElement;
  const form = document.getElementById("ts-form") as HTMLElement;
  const actions = document.getElementById("ts-actions") as HTMLElement;
  let editing: Template = blankTemplate();
  let saving = false;

  function renderSide(): void {
    const templates = deps.getTemplates();
    side.innerHTML = `<button class="pp-button" type="button" data-ts-new>สร้างเทมเพลตใหม่</button>
      ${templates
        .map(template => {
          const selected = template.id === editing.id;
          return `<div class="gcs-row" data-ts-pick="${escapeHtml(template.id)}" data-selected="${selected ? "true" : "false"}" role="button" tabindex="0">
            <span class="gcs-row-main">
              <span class="gcs-row-title">${escapeHtml(template.name)}</span>
              <span class="gcs-row-sub">${escapeHtml(describeTemplate(template))}</span>
            </span>
          </div>`;
        })
        .join("")}`;
  }

  function renderForm(): void {
    const { watermark, footer, frame } = editing;
    form.innerHTML = `
      <div class="pp-field">
        <label for="ts-name">ชื่อเทมเพลต</label>
        <input class="pp-input" id="ts-name" type="text" value="${escapeHtml(editing.name)}" autocomplete="off">
      </div>

      <h3 class="pp-section-header">ลายน้ำ (Watermark)</h3>
      ${checkField("ts-wm-on", "เปิดใช้ลายน้ำ", watermark.enabled)}
      <div class="gcs-form-grid">
        <div class="pp-field">
          <label for="ts-wm-text">ข้อความ / แฮนเดิล</label>
          <input class="pp-input" id="ts-wm-text" type="text" value="${escapeHtml(watermark.text)}" placeholder="@mybrand">
        </div>
        <div class="pp-field">
          <label for="ts-wm-pos">ตำแหน่ง</label>
          <select class="pp-input" id="ts-wm-pos">
            ${WATERMARK_POSITIONS.map(item => `<option value="${item.id}" ${item.id === watermark.position ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}
          </select>
        </div>
        ${rangeField("ts-wm-opacity", "ความโปร่งใส", Math.round(watermark.opacity * 100), 2, 100, "%")}
        ${rangeField("ts-wm-size", "ขนาด", watermark.size, 8, 64, " px")}
      </div>

      <h3 class="pp-section-header">Footer</h3>
      ${checkField("ts-ft-on", "เปิดใช้ฟุตเตอร์", footer.enabled)}
      <div class="gcs-form-grid">
        <div class="pp-field">
          <label for="ts-ft-brand">ข้อความแบรนด์</label>
          <input class="pp-input" id="ts-ft-brand" type="text" value="${escapeHtml(footer.brand)}" placeholder="Brand Mint Studio">
        </div>
        <div class="pp-field">
          <label for="ts-ft-contact">ช่องทางติดต่อ / URL</label>
          <input class="pp-input" id="ts-ft-contact" type="text" value="${escapeHtml(footer.contact)}" placeholder="brandmint.co">
        </div>
      </div>
      ${checkField("ts-ft-pages", "แสดงเลขหน้าสไลด์อัตโนมัติ (เช่น 1/4)", footer.showPageNumbers)}
      ${checkField("ts-ft-divider", "แสดงเส้นคั่นเหนือฟุตเตอร์", footer.showDivider)}

      <h3 class="pp-section-header">กรอบ (Frame)</h3>
      <div class="pp-field">
        <label for="ts-fr-kind">รูปแบบกรอบ</label>
        <select class="pp-input" id="ts-fr-kind">
          ${FRAME_KINDS.map(item => `<option value="${item.id}" ${item.id === frame.kind ? "selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}
        </select>
      </div>
      <div class="gcs-form-grid">
        ${rangeField("ts-fr-thickness", "ความหนา", frame.thickness, 1, 14, " px")}
        ${rangeField("ts-fr-padding", "ระยะขอบ", frame.padding, 8, 96, " px")}
      </div>
      ${checkField("ts-fr-shadow", "เปิดเงาใต้การ์ด", frame.shadow)}
      <div class="gcs-preview-frame"><canvas id="ts-preview" width="520" height="300"></canvas></div>`;
    renderPreview();
  }

  function renderPreview(): void {
    const canvas = document.getElementById("ts-preview") as HTMLCanvasElement | null;
    if (!canvas) return;
    const draft = deps.getDraft();
    const theme = findTheme(draft.themeId, deps.getCustomThemes());
    deps.paintInto(canvas, draft, theme, editing, deps.getSlideIndex(), 500, 240);
  }

  function renderActions(): void {
    const exists = deps.getTemplates().some(template => template.id === editing.id);
    actions.innerHTML = `
      ${exists ? `<button class="pp-button" type="button" data-ts-duplicate>ทำสำเนา</button>
      <button class="pp-button" type="button" data-ts-delete data-variant="danger">ลบเทมเพลต</button>` : ""}
      <button class="pp-button" type="button" data-variant="primary" data-ts-save>บันทึกเทมเพลต</button>`;
  }

  function renderAll(): void {
    renderSide();
    renderForm();
    renderActions();
  }

  function readForm(): Template {
    const input = (id: string) => document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    const checked = (id: string, fallback: boolean) => {
      const node = input(id) as HTMLInputElement | null;
      return node ? node.checked : fallback;
    };
    const numValue = (id: string, fallback: number) => {
      const node = input(id);
      const parsed = node ? Number(node.value) : NaN;
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    return {
      ...editing,
      name: (input("ts-name")?.value ?? editing.name).trim() || editing.name,
      watermark: {
        enabled: checked("ts-wm-on", editing.watermark.enabled),
        text: input("ts-wm-text")?.value ?? editing.watermark.text,
        position: (input("ts-wm-pos")?.value ?? editing.watermark.position) as WatermarkPosition,
        opacity: Math.min(1, Math.max(0.02, numValue("ts-wm-opacity", 45) / 100)),
        size: numValue("ts-wm-size", editing.watermark.size),
      },
      footer: {
        enabled: checked("ts-ft-on", editing.footer.enabled),
        brand: input("ts-ft-brand")?.value ?? editing.footer.brand,
        contact: input("ts-ft-contact")?.value ?? editing.footer.contact,
        showPageNumbers: checked("ts-ft-pages", editing.footer.showPageNumbers),
        showDivider: checked("ts-ft-divider", editing.footer.showDivider),
      },
      frame: {
        kind: (input("ts-fr-kind")?.value ?? editing.frame.kind) as FrameKind,
        thickness: numValue("ts-fr-thickness", editing.frame.thickness),
        padding: numValue("ts-fr-padding", editing.frame.padding),
        shadow: checked("ts-fr-shadow", editing.frame.shadow),
      },
    };
  }

  function wire(): void {
    side.addEventListener("click", event => {
      const target = (event.target as HTMLElement).closest("[data-ts-pick], [data-ts-new]") as HTMLElement | null;
      if (!target) return;
      if (target.hasAttribute("data-ts-new")) {
        editing = blankTemplate();
        renderAll();
        return;
      }
      const picked = deps.getTemplates().find(template => template.id === target.dataset.tsPick);
      if (picked) {
        editing = { ...picked, watermark: { ...picked.watermark }, footer: { ...picked.footer }, frame: { ...picked.frame } };
        renderAll();
      }
    });

    side.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      const target = (event.target as HTMLElement).closest("[data-ts-pick]") as HTMLElement | null;
      if (!target) return;
      const picked = deps.getTemplates().find(template => template.id === target.dataset.tsPick);
      if (picked) {
        editing = { ...picked, watermark: { ...picked.watermark }, footer: { ...picked.footer }, frame: { ...picked.frame } };
        renderAll();
      }
    });

    form.addEventListener("input", event => {
      const target = event.target as HTMLInputElement | HTMLSelectElement;
      if (target.dataset.rangeInput !== undefined) {
        const badge = document.querySelector(`[data-range-value="${target.id}"]`);
        if (badge) {
          const suffix = target.id.includes("opacity") ? "%" : " px";
          badge.textContent = `${target.value}${suffix}`;
        }
      }
      editing = { ...editing, ...readForm(), id: editing.id, createdAt: editing.createdAt };
      renderPreview();
    });

    form.addEventListener("change", () => {
      editing = { ...editing, ...readForm(), id: editing.id, createdAt: editing.createdAt };
      renderPreview();
    });

    actions.addEventListener("click", async event => {
      const target = event.target as HTMLElement;
      if (target.closest("[data-ts-duplicate]")) {
        try {
          const saved = await deps.api.duplicateTemplate(editing.id);
          deps.setTemplates([...deps.getTemplates(), saved]);
          editing = { ...saved, watermark: { ...saved.watermark }, footer: { ...saved.footer }, frame: { ...saved.frame } };
          renderAll();
          deps.toast(`ทำสำเนาเป็น “${saved.name}” แล้ว`, "success");
        } catch (error) {
          deps.toast(deps.errorMessage(error), "error");
        }
        return;
      }
      if (target.closest("[data-ts-delete]")) {
        const confirmed = await confirmDialog({
          title: "ลบเทมเพลตนี้?",
          message: `เทมเพลต “${editing.name}” จะถูกลบ การ์ดที่ใช้อยู่จะไม่ถูกลบ แต่จะไม่มีเทมเพลตครอบ`,
          confirmLabel: "ลบเทมเพลต",
          danger: true,
        });
        if (!confirmed) return;
        try {
          await deps.api.deleteTemplate(editing.id);
          deps.setTemplates(deps.getTemplates().filter(template => template.id !== editing.id));
          const draft = deps.getDraft();
          if (draft.templateId === editing.id) deps.setDraft({ ...draft, templateId: "" });
          editing = blankTemplate();
          renderAll();
          deps.toast("ลบเทมเพลตแล้ว", "success");
        } catch (error) {
          deps.toast(deps.errorMessage(error), "error");
        }
        return;
      }
      const saveButton = target.closest("[data-ts-save]") as HTMLButtonElement | null;
      if (!saveButton || saving) return;
      saving = true;
      setButtonBusy(saveButton, true, "บันทึกเทมเพลต", "กำลังบันทึก…");
      try {
        const payload = readForm();
        const saved = await deps.api.saveTemplate(payload);
        const list = deps.getTemplates();
        const next = list.some(template => template.id === saved.id)
          ? list.map(template => (template.id === saved.id ? saved : template))
          : [...list, saved];
        deps.setTemplates(next);
        editing = { ...saved, watermark: { ...saved.watermark }, footer: { ...saved.footer }, frame: { ...saved.frame } };
        const draft = deps.getDraft();
        deps.setDraft({ ...draft, templateId: saved.id });
        renderAll();
        deps.toast(`บันทึกเทมเพลต “${saved.name}” แล้ว`, "success");
      } catch (error) {
        deps.toast(deps.errorMessage(error), "error");
      } finally {
        saving = false;
        setButtonBusy(saveButton, false, "บันทึกเทมเพลต", "กำลังบันทึก…");
      }
    });
  }

  wire();

  return {
    open(templateId?: string) {
      const draft = deps.getDraft();
      const found = deps.getTemplates().find(template => template.id === (templateId ?? draft.templateId));
      editing = found
        ? { ...found, watermark: { ...found.watermark }, footer: { ...found.footer }, frame: { ...found.frame } }
        : blankTemplate();
      renderAll();
      openDialog(dialog);
    },
  };
}

export function createExportDialog(deps: StudioDeps) {
  const dialog = document.getElementById("dlg-export") as HTMLDialogElement;
  const form = document.getElementById("ex-form") as HTMLElement;
  const actions = document.getElementById("ex-actions") as HTMLElement;
  let scale = 2;
  let busy = false;

  function render(): void {
    const draft = deps.getDraft();
    const aspect = aspectOf(draft.aspect);
    const slides = activeSlides(draft);
    const total = draft.mode === "carousel" ? draft.slides.length : 1;
    const pixelW = Math.round(aspect.width * scale);
    const pixelH = Math.round(aspect.height * scale);
    form.innerHTML = `
      <div class="pp-field">
        <label for="ex-scale">ความละเอียด</label>
        <div class="pp-segmented" id="ex-scale" role="group" aria-label="ความละเอียด">
          <button type="button" data-scale="1" aria-pressed="${scale === 1}">1x</button>
          <button type="button" data-scale="2" aria-pressed="${scale === 2}">2x</button>
        </div>
      </div>
      <div class="gcs-meta-list">
        <div class="gcs-meta-row"><dt>อัตราส่วน</dt><dd>${escapeHtml(aspect.label)} · ${escapeHtml(aspect.hint)}</dd></div>
        <div class="gcs-meta-row"><dt>ขนาดไฟล์จริง</dt><dd class="pp-num">${pixelW} × ${pixelH} px</dd></div>
        <div class="gcs-meta-row"><dt>จำนวนภาพ</dt><dd class="pp-num">${total} ภาพ${draft.mode === "carousel" ? " (1 ไฟล์ต่อสไลด์)" : ""}</dd></div>
        <div class="gcs-meta-row"><dt>ชื่อไฟล์</dt><dd class="pp-truncate" data-pp-tooltip="${escapeHtml(suggestFilename(draft, 0, total, scale))}" title="${escapeHtml(suggestFilename(draft, 0, total, scale))}">${escapeHtml(suggestFilename(draft, 0, total, scale))}</dd></div>
      </div>
      <p class="pp-status" id="ex-status" role="status">พร้อม export PNG</p>`;
  }

  function renderActions(): void {
    const draft = deps.getDraft();
    const isCarousel = draft.mode === "carousel" && draft.slides.length > 1;
    actions.innerHTML = `
      <button class="pp-button" type="button" data-pp-modal-close data-variant="ghost">ปิด</button>
      ${isCarousel ? `<button class="pp-button" type="button" id="btn-export-folder">บันทึกทุกสไลด์ลงโฟลเดอร์</button>` : ""}
      <button class="pp-button" type="button" id="btn-export-save" data-variant="primary">บันทึก PNG (${scale}x)</button>`;
  }

  function setStatus(message: string, state: "info" | "error" | "success" = "info"): void {
    const node = document.getElementById("ex-status");
    if (!node) return;
    node.dataset.state = state === "info" ? "idle" : state;
    node.textContent = message;
  }

  function currentTheme(): Theme {
    return findTheme(deps.getDraft().themeId, deps.getCustomThemes());
  }

  function currentTemplate(): Template | null {
    const draft = deps.getDraft();
    return deps.getTemplates().find(template => template.id === draft.templateId) ?? null;
  }

  function wire(): void {
    form.addEventListener("click", event => {
      const target = (event.target as HTMLElement).closest("[data-scale]") as HTMLElement | null;
      if (!target) return;
      scale = Number(target.dataset.scale) === 1 ? 1 : 2;
      render();
      renderActions();
    });

    actions.addEventListener("click", async event => {
      const target = event.target as HTMLElement;
      if (busy) return;
      if (target.closest("#btn-export-save")) {
        const button = target.closest("#btn-export-save") as HTMLButtonElement;
        busy = true;
        setButtonBusy(button, true, "บันทึก PNG", "กำลังเรนเดอร์…");
        setStatus("กำลังเรนเดอร์ภาพความละเอียดสูง…");
        try {
          const draft = deps.getDraft();
          const total = draft.mode === "carousel" ? draft.slides.length : 1;
          const dataUrl = await deps.renderCanvasToDataUrl(draft, currentTheme(), currentTemplate(), deps.getSlideIndex(), total, scale);
          const picked = await deps.host.saveFile({ defaultPath: suggestFilename(draft, deps.getSlideIndex(), total, scale) });
          if (picked.canceled || !picked.path) {
            setStatus("ยกเลิกการบันทึกแล้ว ยังไม่ได้เขียนไฟล์");
            return;
          }
          const saved = await deps.api.saveExport(picked.path, dataUrl);
          setStatus(`บันทึก PNG แล้ว ${Math.round(saved.bytes / 1024)} KB`, "success");
          deps.toast("บันทึก PNG สำเร็จ", "success");
        } catch (error) {
          const message = deps.errorMessage(error);
          setStatus(`บันทึกไม่สำเร็จ: ${message}`, "error");
        } finally {
          busy = false;
          setButtonBusy(button, false, "บันทึก PNG", "กำลังเรนเดอร์…");
          renderActions();
        }
        return;
      }
      if (target.closest("#btn-export-folder")) {
        const button = target.closest("#btn-export-folder") as HTMLButtonElement;
        busy = true;
        setButtonBusy(button, true, "บันทึกทุกสไลด์ลงโฟลเดอร์", "กำลังเรนเดอร์…");
        setStatus("กำลังเรนเดอร์ทุกสไลด์…");
        try {
          const draft = deps.getDraft();
          const total = draft.slides.length;
          const folder = await deps.host.pickFolder({ title: "เลือกโฟลเดอร์สำหรับบันทึกสไลด์" });
          if (folder.canceled || !folder.path) {
            setStatus("ยกเลิกการเลือกโฟลเดอร์แล้ว");
            return;
          }
          const files: { name: string; dataUrl: string }[] = [];
          for (let index = 0; index < total; index += 1) {
            const dataUrl = await deps.renderCanvasToDataUrl(draft, currentTheme(), currentTemplate(), index, total, scale);
            files.push({ name: suggestFilename(draft, index, total, scale), dataUrl });
            setStatus(`เรนเดอร์สไลด์ ${index + 1}/${total}…`);
          }
          const result = await deps.api.saveExportFolder(folder.path, files);
          setStatus(`บันทึกครบ ${result.files.length} ไฟล์ลงโฟลเดอร์แล้ว`, "success");
          deps.toast(`บันทึก ${result.files.length} สไลด์แล้ว`, "success");
        } catch (error) {
          setStatus(`บันทึกไม่สำเร็จ: ${deps.errorMessage(error)}`, "error");
        } finally {
          busy = false;
          setButtonBusy(button, false, "บันทึกทุกสไลด์ลงโฟลเดอร์", "กำลังเรนเดอร์…");
          renderActions();
        }
      }
    });
  }

  wire();

  return {
    open() {
      scale = 2;
      render();
      renderActions();
      openDialog(dialog);
    },
  };
}

export function createPresentDialog(deps: StudioDeps) {
  const dialog = document.getElementById("dlg-present") as HTMLDialogElement;
  const canvas = document.getElementById("present-canvas") as HTMLCanvasElement;
  const counter = document.getElementById("present-counter") as HTMLElement;
  const stage = document.getElementById("pr-stage") as HTMLElement;

  function total(): number {
    const draft = deps.getDraft();
    return draft.mode === "carousel" ? Math.max(1, draft.slides.length) : 1;
  }

  function clampIndex(index: number): number {
    const max = total() - 1;
    return Math.min(max, Math.max(0, index));
  }

  function fitDialog(): void {
    const draft = deps.getDraft();
    const aspect = aspectOf(draft.aspect);
    const ratio = aspect.width / aspect.height;
    const controls = 72;
    const gutter = 48;
    const availWidth = Math.max(320, window.innerWidth * 0.94);
    const availHeight = Math.max(260, window.innerHeight * 0.92 - controls);
    let stageWidth = availWidth - gutter;
    let stageHeight = stageWidth / ratio;
    const maxStageHeight = availHeight - gutter;
    if (stageHeight > maxStageHeight) {
      stageHeight = maxStageHeight;
      stageWidth = stageHeight * ratio;
    }
    const dialogWidth = Math.min(window.innerWidth * 0.96, Math.round(stageWidth + gutter));
    const dialogHeight = Math.min(window.innerHeight * 0.94, Math.round(stageHeight + gutter + controls));
    dialog.style.width = `${dialogWidth}px`;
    dialog.style.height = `${dialogHeight}px`;
    dialog.style.maxWidth = `${dialogWidth}px`;
    dialog.style.maxHeight = `${dialogHeight}px`;
    dialog.dataset.ppPresentAspect = draft.aspect;
    dialog.dataset.ppPresentRatio = ratio.toFixed(4);
    dialog.dataset.ppPresentFrame = `${dialogWidth}x${dialogHeight}`;
  }

  function paint(): void {
    const draft = deps.getDraft();
    const index = clampIndex(deps.getSlideIndex());
    const theme = findTheme(draft.themeId, deps.getCustomThemes());
    const template = deps.getTemplates().find(item => item.id === draft.templateId) ?? null;
    fitDialog();
    const rect = stage.getBoundingClientRect();
    const maxWidth = Math.max(240, rect.width - 32);
    const maxHeight = Math.max(180, rect.height - 32);
    deps.paintInto(canvas, draft, theme, template, index, maxWidth, maxHeight);
    counter.textContent = `${index + 1} / ${total()}`;
    canvas.dataset.ppPresentSlide = `${index + 1}/${total()}`;
    const meta = document.getElementById("present-slide-meta");
    const aspect = aspectOf(draft.aspect);
    if (meta) meta.textContent = `${draft.aspect} · ${aspect.width} × ${aspect.height}`;
    const prev = document.getElementById("btn-prev") as HTMLButtonElement | null;
    const next = document.getElementById("btn-next") as HTMLButtonElement | null;
    if (prev) prev.disabled = index <= 0;
    if (next) next.disabled = index >= total() - 1;
  }

  function move(delta: number): void {
    const next = clampIndex(deps.getSlideIndex() + delta);
    deps.setSlideIndex(next);
    paint();
  }

  function onKey(event: KeyboardEvent): void {
    if (!dialog.open) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
    }
  }

  function onResize(): void {
    if (dialog.open) paint();
  }

  function wire(): void {
    document.getElementById("btn-prev")?.addEventListener("click", () => move(-1));
    document.getElementById("btn-next")?.addEventListener("click", () => move(1));
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    dialog.addEventListener("close", () => {
      deps.setSlideIndex(clampIndex(deps.getSlideIndex()));
    });
  }

  return {
    wire,
    open() {
      fitDialog();
      openDialog(dialog);
      paint();
      window.setTimeout(() => {
        if (dialog.open) {
          fitDialog();
          paint();
        }
      }, 60);
    },
    repaint: paint,
  };
}

export function describeSlideTotal(draft: Draft): string {
  const total = draft.mode === "carousel" ? draft.slides.length : 1;
  return total > 1 ? `${total} สไลด์` : "การ์ดเดียว";
}

export function frameAspectStyle(draft: Draft): string {
  const aspect = aspectOf(draft.aspect);
  return aspectRatioStyle(aspect.width, aspect.height);
}

export { ponpokoLoaderHtml };
