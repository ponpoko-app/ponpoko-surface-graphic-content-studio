import type { ImageLayers } from "./imageLayers";

export type AspectId = "1:1" | "4:5" | "16:9" | "9:16";

export type Mode = "single" | "carousel";

export type GradientDirection = "vertical" | "diagonal" | "radial" | "horizontal";

export type WatermarkPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "center-diagonal";

export type FrameKind =
  | "none"
  | "hairline"
  | "double"
  | "rounded"
  | "editorial"
  | "macos";

export interface AspectSpec {
  id: AspectId;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export interface Theme {
  id: string;
  name: string;
  isPreset: boolean;
  bg: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
  gradientDir: GradientDirection;
  createdAt: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  position: WatermarkPosition;
  opacity: number;
  size: number;
}

export interface FooterConfig {
  enabled: boolean;
  brand: string;
  contact: string;
  showPageNumbers: boolean;
  showDivider: boolean;
}

export interface FrameConfig {
  kind: FrameKind;
  thickness: number;
  padding: number;
  shadow: boolean;
}

export interface Template {
  id: string;
  name: string;
  watermark: WatermarkConfig;
  footer: FooterConfig;
  frame: FrameConfig;
  createdAt: string;
}

export interface Slide {
  id: string;
  title: string;
  subtitle: string;
}

export interface Draft {
  id: string;
  title: string;
  subtitle: string;
  tags: string[];
  caption: string;
  mode: Mode;
  aspect: AspectId;
  themeId: string;
  templateId: string;
  imageDataUrl: string;
  imageLayers?: ImageLayers;
  slides: Slide[];
  updatedAt: string;
}

export interface StatusCounts {
  drafts: number;
  themes: number;
  templates: number;
}

export interface StatusResult {
  ok: boolean;
  dbPath: string;
  counts: StatusCounts;
}

export interface StudioData {
  drafts: Draft[];
  themes: Theme[];
  templates: Template[];
}

export interface ImageReadResult {
  name: string;
  mime: string;
  bytes: number;
  dataUrl: string;
}

export interface ExportSaveResult {
  path: string;
  bytes: number;
  fallback: boolean;
}

export interface ExportFolderResult {
  dir: string;
  files: { name: string; path: string; bytes: number }[];
}

export type BackendMethods = {
  "app.status": readonly [Record<string, never>, StatusResult];
  "drafts.list": readonly [Record<string, never>, { drafts: Draft[] }];
  "drafts.save": readonly [{ draft: Draft }, { draft: Draft }];
  "drafts.delete": readonly [{ id: string }, { ok: boolean }];
  "drafts.duplicate": readonly [{ id: string }, { draft: Draft }];
  "themes.list": readonly [Record<string, never>, { themes: Theme[] }];
  "themes.save": readonly [{ theme: Theme }, { theme: Theme }];
  "themes.delete": readonly [{ id: string }, { ok: boolean }];
  "templates.list": readonly [Record<string, never>, { templates: Template[] }];
  "templates.save": readonly [{ template: Template }, { template: Template }];
  "templates.delete": readonly [{ id: string }, { ok: boolean }];
  "templates.duplicate": readonly [{ id: string }, { template: Template }];
  "seed.apply": readonly [Record<string, never>, StudioData];
  "image.read": readonly [{ path: string }, ImageReadResult];
  "export.save": readonly [{ path: string; dataUrl: string }, ExportSaveResult];
  "export.save_folder": readonly [
    { dir: string; files: { name: string; dataUrl: string }[] },
    ExportFolderResult,
  ];
};

export interface StudioApi {
  status(): Promise<StatusResult>;
  listDrafts(): Promise<Draft[]>;
  saveDraft(draft: Draft): Promise<Draft>;
  deleteDraft(id: string): Promise<void>;
  duplicateDraft(id: string): Promise<Draft>;
  listThemes(): Promise<Theme[]>;
  saveTheme(theme: Theme): Promise<Theme>;
  deleteTheme(id: string): Promise<void>;
  listTemplates(): Promise<Template[]>;
  saveTemplate(template: Template): Promise<Template>;
  deleteTemplate(id: string): Promise<void>;
  duplicateTemplate(id: string): Promise<Template>;
  seed(): Promise<StudioData>;
  readImage(path: string): Promise<ImageReadResult>;
  saveExport(path: string, dataUrl: string): Promise<ExportSaveResult>;
  saveExportFolder(
    dir: string,
    files: { name: string; dataUrl: string }[],
  ): Promise<ExportFolderResult>;
}
