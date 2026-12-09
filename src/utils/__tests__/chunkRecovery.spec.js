// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { isChunkLoadError, handleChunkLoadError } from "../chunkRecovery.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("chunkRecovery — recuperación automática ante deploy nuevo", () => {
  it("reconoce errores de módulo/chunk en Safari, Chrome y Firefox", () => {
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(
      isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://app/assets/X.js"))
    ).toBe(true);
    expect(isChunkLoadError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new Error("Network error genérico"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it("recarga hacia la ruta destino una sola vez y evita bucles durante el enfriamiento", () => {
    const storage = createMemoryStorage();
    const assign = vi.fn();
    const reload = vi.fn();
    let clock = 100000;
    const now = () => clock;

    const err = new TypeError("Importing a module script failed.");

    // Primera detección: recarga a la ruta solicitada
    expect(handleChunkLoadError(err, "/operaciones?tab=boletas", { storage, assign, reload, now })).toBe(true);
    expect(assign).toHaveBeenCalledWith("/operaciones?tab=boletas");
    expect(reload).not.toHaveBeenCalled();

    // Segunda detección inmediata (dentro de 15s): NO entra en bucle
    clock += 2000;
    expect(handleChunkLoadError(err, "/operaciones?tab=boletas", { storage, assign, reload, now })).toBe(false);
    expect(assign).toHaveBeenCalledTimes(1);

    // Pasado el enfriamiento (>15s): permite recuperarse en un futuro deploy
    clock += 20000;
    expect(handleChunkLoadError(err, "", { storage, assign, reload, now })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("ignora errores que no son de carga de chunks", () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();
    expect(handleChunkLoadError(new Error("Error de validación"), "/panel", { storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
