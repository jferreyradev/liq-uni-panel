import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  validarRegla,
  validarAmbito,
  validarTodo,
  listarReglas,
} from "../services/validadorService";

const mockLeerDatos = vi.fn();
vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
}));

describe("validaciones/services/validadorService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("listarReglas devuelve el catálogo y permite filtrar por ámbito", () => {
    const todas = listarReglas();
    expect(todas.length).toBeGreaterThanOrEqual(4);

    const soloAcred = listarReglas({ ambito: "acreditaciones" });
    expect(soloAcred.every((r) => r.ambito === "acreditaciones")).toBe(true);
    expect(soloAcred.some((r) => r.codigo === "VAL-002")).toBe(true);
  });

  it("validarRegla ejecuta la regla solicitada", async () => {
    mockLeerDatos.mockResolvedValueOnce({
      operacionOk: true,
      datos: [{ DOCUMENTO: 1001, NETO: 25000 }],
    });

    const resultado = await validarRegla("VAL-001");
    expect(resultado.codigo).toBe("VAL-001");
    expect(resultado.ok).toBe(true);
    expect(resultado.totalInconsistencias).toBe(0);
  });

  it("validarAmbito solo ejecuta las reglas del ámbito seleccionado", async () => {
    mockLeerDatos.mockResolvedValue({
      operacionOk: true,
      datos: [],
    });

    const res = await validarAmbito("acreditaciones");
    expect(res.ambito).toBe("acreditaciones");
    expect(res.totalReglas).toBe(1);
    expect(res.resultados[0].codigo).toBe("VAL-002");
  });

  it("validarTodo consolida métricas globales de errores y advertencias", async () => {
    // Simulamos respuesta vacía limpia para todas las vistas
    mockLeerDatos.mockResolvedValue({
      operacionOk: true,
      datos: [],
    });

    const res = await validarTodo();
    expect(res.totalReglas).toBeGreaterThanOrEqual(4);
    expect(res.totalInconsistencias).toBe(0);
    expect(res.totalReglasValidas).toBe(res.totalReglas);
  });
});
