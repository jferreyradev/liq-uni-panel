import { describe, it, expect, vi, beforeEach } from "vitest";
import { reglaNetosNegativos } from "../rules/reglaNetosNegativos";
import { reglaCbusAcreditacion } from "../rules/reglaCbusAcreditacion";
import { reglaCuilAgentes } from "../rules/reglaCuilAgentes";
import { reglaRetencionesExcesivas } from "../rules/reglaRetencionesExcesivas";

const mockLeerDatos = vi.fn();
vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
}));

describe("validaciones/rules - Reglas de consistencia de liquidación", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("VAL-001: Netos Negativos o Cero", () => {
    it("detecta agentes con NETO <= 0", async () => {
      mockLeerDatos.mockResolvedValueOnce({
        operacionOk: true,
        datos: [
          { DOCUMENTO: 1001, APELLIDO: "PEREZ", NETO: 50000, HABERES: 70000, RETENCIONES: 20000 },
          { DOCUMENTO: 1002, APELLIDO: "GOMEZ", NETO: -1500, HABERES: 20000, RETENCIONES: 21500 },
          { DOCUMENTO: 1003, APELLIDO: "LOPEZ", NETO: 0, HABERES: 10000, RETENCIONES: 10000 },
        ],
      });

      const res = await reglaNetosNegativos.ejecutar({ queryStr: "Periodo=01/11/2026" });

      expect(res.ok).toBe(false);
      expect(res.inconsistencias).toHaveLength(2);
      expect(res.inconsistencias[0].documento).toBe(1002);
      expect(res.inconsistencias[1].documento).toBe(1003);
    });

    it("retorna ok=true si no hay netos negativos", async () => {
      mockLeerDatos.mockResolvedValueOnce({
        operacionOk: true,
        datos: [{ DOCUMENTO: 1001, NETO: 50000 }],
      });

      const res = await reglaNetosNegativos.ejecutar();
      expect(res.ok).toBe(true);
      expect(res.inconsistencias).toHaveLength(0);
    });
    it("enriquece NETO desde view/resumenSueldos cuando view/liq no trae la columna NETO", async () => {
      mockLeerDatos.mockImplementation(async (url) => {
        if (url.startsWith("view/liq")) {
          return {
            operacionOk: true,
            datos: [
              { REPARTICIONID: 400, ORDEN: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", NOMBRE: "JUAN" },
              { REPARTICIONID: 400, ORDEN: 20, DOCUMENTO: 1002, APELLIDO: "GOMEZ", NOMBRE: "ANA" },
            ],
          };
        }
        if (url.startsWith("view/resumenSueldos")) {
          return {
            operacionOk: true,
            datos: [
              { IDREP: 400, ORDEN: 10, DOCUMENTO: 1001, NETO: 95000 },
              { IDREP: 400, ORDEN: 20, DOCUMENTO: 1002, NETO: -3200 },
            ],
          };
        }
        return { operacionOk: true, datos: [] };
      });

      const res = await reglaNetosNegativos.ejecutar({ queryStr: "Periodo=01/11/2026" });
      expect(res.ok).toBe(false);
      expect(res.totalNegativos).toBe(1);
      expect(res.inconsistencias).toHaveLength(1);
      expect(res.inconsistencias[0].documento).toBe(1002);
      expect(res.inconsistencias[0].esNegativo).toBe(true);
    });
  });

  describe("VAL-002: CBU en Acreditaciones", () => {
    it("detecta agentes con neto > 0 sin CBU, con longitud != 22 o dígito verificador inválido", async () => {
      mockLeerDatos.mockResolvedValueOnce({
        operacionOk: true,
        datos: [
          { DOCUMENTO: 1001, NETO: 50000, CBU: "2850600140081000535857" }, // Válido (Módulo 10)
          { DOCUMENTO: 1002, NETO: 40000, CBU: "" }, // Vacío
          { DOCUMENTO: 1003, NETO: 30000, CBU: "123456" }, // Corto
          { DOCUMENTO: 1004, NETO: 0, CBU: "" }, // Neto 0 (no cobra, no es inconsistencia)
          { DOCUMENTO: 1005, NETO: 25000, CBU: "0110123400000012345678" }, // 22 dígitos pero DV inválido
        ],
      });

      const res = await reglaCbusAcreditacion.ejecutar({ queryStr: "Periodo=01/11/2026" });

      expect(res.ok).toBe(false);
      expect(res.inconsistencias).toHaveLength(3);
      expect(res.inconsistencias[0].documento).toBe(1002);
      expect(res.inconsistencias[1].documento).toBe(1003);
      expect(res.inconsistencias[2].documento).toBe(1005);
      expect(res.inconsistencias[2].motivo).toContain("Dígito verificador");
    });

    it("en modo preAcreditacion cruza view/liq con persona y excluye cargos bloqueados", async () => {
      mockLeerDatos.mockImplementation(async (url) => {
        if (url.startsWith("view/liq")) {
          return {
            operacionOk: true,
            datos: [
              { PERSONAID: 1, DOCUMENTO: 1001, REPARTICIONID: 400, ORDEN: 10, NETO: 80000 },
              { PERSONAID: 2, DOCUMENTO: 1002, REPARTICIONID: 400, ORDEN: 20, NETO: 90000 },
            ],
          };
        }
        if (url === "persona") {
          return {
            operacionOk: true,
            datos: [
              { ID: 1, DOCUMENTO: 1001, CBU: "2850600140081000535857" },
              { ID: 2, DOCUMENTO: 1002, CBU: "" },
            ],
          };
        }
        return { operacionOk: true, datos: [] };
      });

      const resSinBloqueo = await reglaCbusAcreditacion.ejecutar({
        queryStr: "Periodo=01/11/2026",
        preAcreditacion: true,
      });
      expect(resSinBloqueo.ok).toBe(false);
      expect(resSinBloqueo.inconsistencias).toHaveLength(1);
      expect(resSinBloqueo.inconsistencias[0].documento).toBe(1002);

      const resConBloqueo = await reglaCbusAcreditacion.ejecutar({
        queryStr: "Periodo=01/11/2026",
        preAcreditacion: true,
        clavesBloqueadas: ["400-20"],
      });
      expect(resConBloqueo.ok).toBe(true);
      expect(resConBloqueo.totalBloqueadosOmitidos).toBe(1);
    });
  });

  describe("VAL-003: CUIL en Agentes", () => {
    it("detecta CUIL nulo o con longitud incorrecta", async () => {
      mockLeerDatos.mockResolvedValueOnce({
        operacionOk: true,
        datos: [
          { DOCUMENTO: 1001, PERSONACUIL: "20301234568" }, // Válido
          { DOCUMENTO: 1002, PERSONACUIL: "0" }, // Cero
          { DOCUMENTO: 1003, PERSONACUIL: "20123" }, // Inválido
        ],
      });

      const res = await reglaCuilAgentes.ejecutar();

      expect(res.ok).toBe(false);
      expect(res.inconsistencias).toHaveLength(2);
      expect(res.inconsistencias[0].documento).toBe(1002);
      expect(res.inconsistencias[1].documento).toBe(1003);
    });
  });

  describe("VAL-004: Retenciones Excesivas", () => {
    it("detecta cuando las retenciones superan los haberes", async () => {
      mockLeerDatos.mockResolvedValueOnce({
        operacionOk: true,
        datos: [
          { DOCUMENTO: 1001, HABERES: 100000, RETENCIONES: 40000 }, // Normal
          { DOCUMENTO: 1002, HABERES: 50000, RETENCIONES: 60000 }, // Retenciones > Haberes
        ],
      });

      const res = await reglaRetencionesExcesivas.ejecutar();

      expect(res.ok).toBe(false);
      expect(res.inconsistencias).toHaveLength(1);
      expect(res.inconsistencias[0].documento).toBe(1002);
    });
  });
});
