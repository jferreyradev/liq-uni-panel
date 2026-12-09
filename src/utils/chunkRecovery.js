const STORAGE_RELOAD_KEY = "liq_chunk_reload_at";
const RELOAD_COOLDOWN_MS = 15000;

const CHUNK_ERROR_PATTERNS = [
  "importing a module script failed",
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "loading chunk",
  "chunkloaderror",
  "unable to preload css",
];

/**
 * Determina si un error corresponde a un chunk/módulo dinámico desactualizado
 * (típico cuando queda una pestaña abierta tras publicar un nuevo deploy de Vite).
 */
export function isChunkLoadError(error) {
  if (!error) return false;
  const text = `${error?.name || ""} ${error?.message || ""} ${typeof error === "string" ? error : ""}`.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => text.includes(pattern));
}

/**
 * Recarga la aplicación una sola vez (con enfriamiento en sessionStorage para evitar bucles)
 * cuando se detecta un chunk faltante tras un nuevo deploy.
 *
 * @param {any} error
 * @param {string} [targetPath] ruta destino opcional (desde Vue Router)
 * @param {{ storage?: Storage, reload?: () => void, assign?: (url: string) => void, now?: () => number }} [deps]
 * @returns {boolean} true si se disparó la recarga de recuperación
 */
export function handleChunkLoadError(error, targetPath = "", deps = {}) {
  if (!isChunkLoadError(error)) return false;

  const nowFn = deps.now || (() => Date.now());
  const now = nowFn();
  const storage =
    deps.storage !== undefined
      ? deps.storage
      : typeof window !== "undefined"
        ? window.sessionStorage
        : null;

  try {
    if (storage) {
      const last = Number(storage.getItem(STORAGE_RELOAD_KEY) || 0);
      if (last && now - last < RELOAD_COOLDOWN_MS) {
        return false;
      }
      storage.setItem(STORAGE_RELOAD_KEY, String(now));
    }
  } catch {
    // Si sessionStorage está bloqueado, continuar con recarga segura
  }

  if (targetPath && typeof targetPath === "string") {
    if (deps.assign) {
      deps.assign(targetPath);
      return true;
    }
    if (typeof window !== "undefined" && window.location?.assign) {
      window.location.assign(targetPath);
      return true;
    }
  }

  if (deps.reload) {
    deps.reload();
    return true;
  }
  if (typeof window !== "undefined" && window.location?.reload) {
    window.location.reload();
    return true;
  }
  return false;
}

/**
 * Registra el listener global `vite:preloadError` para recuperar automáticamente
 * fallos de precarga de chunks tras un deploy nuevo.
 */
export function setupChunkRecovery() {
  if (typeof window === "undefined") return;

  window.addEventListener("vite:preloadError", (event) => {
    const recovered = handleChunkLoadError(
      event?.payload || new Error("Failed to fetch dynamically imported module"),
    );
    if (recovered && typeof event?.preventDefault === "function") {
      event.preventDefault();
    }
  });
}
