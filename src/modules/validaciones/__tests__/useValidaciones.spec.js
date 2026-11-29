import { describe, it, expect, vi, beforeEach } from "vitest";
import { useValidaciones } from "../composables/useValidaciones";

const mockLeerDatos = vi.fn();
vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
}));

describe("validaciones/composables/useValidaciones", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mantiene estado reactivo y ejecuta validaciones", async () => {
    mockLeerDatos.mockResolvedValue({
      operacionOk: true,
      datos: [],
    });

    const { validando, resultados, resumen, ejecutarValidaciones } = useValidaciones({
      ambito: "acreditaciones",
    });

    expect(validando.value).toBe(false);
    expect(resultados.value).toHaveLength(0);

    const promesa = ejecutarValidaciones();
    expect(validando.value).toBe(true);

    await promesa;
    expect(validando.value).toBe(false);
    expect(resultados.value.length).toBeGreaterThan(0);
    expect(resumen.value.tieneInconsistencias).toBe(false);
  });
});
