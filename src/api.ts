import type { SurfaceClient } from "@ponpoko-app/surface-sdk";
import type { BackendMethods, Draft, StudioApi, Template, Theme } from "./types";

export function createStudioApi(host: SurfaceClient<BackendMethods>): StudioApi {
  return {
    status: () => host.backend("app.status", {}),
    listDrafts: async () => (await host.backend("drafts.list", {})).drafts,
    saveDraft: async (draft: Draft) => (await host.backend("drafts.save", { draft })).draft,
    deleteDraft: async (id: string) => {
      await host.backend("drafts.delete", { id });
    },
    duplicateDraft: async (id: string) => (await host.backend("drafts.duplicate", { id })).draft,
    listThemes: async () => (await host.backend("themes.list", {})).themes,
    saveTheme: async (theme: Theme) => (await host.backend("themes.save", { theme })).theme,
    deleteTheme: async (id: string) => {
      await host.backend("themes.delete", { id });
    },
    listTemplates: async () => (await host.backend("templates.list", {})).templates,
    saveTemplate: async (template: Template) => (await host.backend("templates.save", { template })).template,
    deleteTemplate: async (id: string) => {
      await host.backend("templates.delete", { id });
    },
    duplicateTemplate: async (id: string) => (await host.backend("templates.duplicate", { id })).template,
    seed: () => host.backend("seed.apply", {}),
    readImage: path => host.backend("image.read", { path }),
    saveExport: (path: string, dataUrl: string) => host.backend("export.save", { path, dataUrl }),
    saveExportFolder: (dir: string, files: { name: string; dataUrl: string }[]) =>
      host.backend("export.save_folder", { dir, files }),
  };
}
