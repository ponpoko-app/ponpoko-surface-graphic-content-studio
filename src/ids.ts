export function newId(): string {
  const source = globalThis.crypto as Crypto | undefined;
  if (source && typeof source.randomUUID === "function") {
    try {
      return source.randomUUID();
    } catch {
      /* fall through to the manual generator */
    }
  }
  if (source && typeof source.getRandomValues === "function") {
    try {
      const bytes = new Uint8Array(16);
      source.getRandomValues(bytes);
      return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    } catch {
      /* fall through to the time-based id */
    }
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
