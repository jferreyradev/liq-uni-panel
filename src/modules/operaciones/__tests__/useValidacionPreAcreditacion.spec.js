// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ref, nextTick } from "vue";
import { flushPromises } from "@vue/test-utils";
import { useValidacionPreAcreditacion } from "../composables/useValidacionPreAcreditacion";

const mockLeerDatos = vi.fn();
vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
}));

const CBU_VALIDO_1 = "2850600140081000535857";
const CBU_VALIDO_2 = "2850600140081000537211";
const CBU_DV_INVALIDO = "0110123400000012345678";

describe("useValidacionPreAcreditacion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("habilita generar acreditación cuando todas las cuentas tienen CBU válido (Módulo 10) y NETO >= 0", async () => {
    mockLeerDatos.mockImplementation(async (url) => {
      if (url.startsWith("view/liq")) {
        return {
          operacionOk: true,
          datos: [
            { PERSONAID: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", NOMBRE: "JUAN", REPARTICIONID: 400, ORDEN: 10, NETO: 150000 },
            { PERSONAID: 20, DOCUMENTO: 1002, APELLIDO: "GOMEZ", NOMBRE: "ANA", REPARTICIONID: 401, ORDEN: 10, NETO: 200000 },
          ],
        };
      }
      if (url === "persona") {
        return {
          operacionOk: true,
          datos: [
            { ID: 10, DOCUMENTO: 1001, CBU: CBU_VALIDO_1 },
            { ID: 20, DOCUMENTO: 1002, CBU: CBU_VALIDO_2 },
          ],
        };
      }
      return { operacionOk: true, datos: [] };
    });

    const periodo = ref("04/2025");
    const estado = useValidacionPreAcreditacion({
      obtenerContexto: () => ({
        periodo: periodo.value,
        tipoliq: 1,
        nroadi: 0,
        esLey: 0,
        clavesBloqueadas: [],
        serverIdRep: 400,
      }),
    });

    await flushPromises();

    expect(estado.validando.value).toBe(false);
    expect(estado.cuentasValidas.value).toBe(true);
    expect(estado.totalAcreditables.value).toBe(2);
    expect(estado.totalCbusInvalidos.value).toBe(0);
    expect(estado.totalNetosNegativos.value).toBe(0);
    expect(estado.puedeGenerar.value).toBe(true);
  });

  it("bloquea estrictamente si hay CBU faltante o dígito verificador inválido (incluso intentando consentir)", async () => {
    mockLeerDatos.mockImplementation(async (url) => {
      if (url.startsWith("view/liq")) {
        return {
          operacionOk: true,
          datos: [
            { PERSONAID: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", REPARTICIONID: 400, ORDEN: 10, NETO: 150000 },
            { PERSONAID: 20, DOCUMENTO: 1002, APELLIDO: "GOMEZ", REPARTICIONID: 400, ORDEN: 20, NETO: 180000 },
          ],
        };
      }
      if (url === "persona") {
        return {
          operacionOk: true,
          datos: [
            { ID: 10, DOCUMENTO: 1001, CBU: "" },
            { ID: 20, DOCUMENTO: 1002, CBU: CBU_DV_INVALIDO },
          ],
        };
      }
      return { operacionOk: true, datos: [] };
    });

    const estado = useValidacionPreAcreditacion({
      obtenerContexto: () => ({
        periodo: "04/2025",
        tipoliq: 1,
        nroadi: 0,
        esLey: 0,
        clavesBloqueadas: [],
        serverIdRep: 400,
      }),
    });

    await flushPromises();

    expect(estado.cuentasValidas.value).toBe(false);
    expect(estado.totalCbusInvalidos.value).toBe(2);
    expect(estado.puedeGenerar.value).toBe(false);

    // El consentimiento de netos negativos nunca destraba CBUs inválidos
    estado.consienteNetosNegativos.value = true;
    expect(estado.puedeGenerar.value).toBe(false);
  });

  it("detecta NETO < 0 vía view/resumenSueldos cuando view/liq no trae NETO y exige consentimiento explícito", async () => {
    mockLeerDatos.mockImplementation(async (url) => {
      if (url.startsWith("view/liq")) {
        return {
          operacionOk: true,
          datos: [
            { PERSONAID: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", NOMBRE: "JUAN", REPARTICIONID: 400, ORDEN: 10 },
            { PERSONAID: 20, DOCUMENTO: 1002, APELLIDO: "LOPEZ", NOMBRE: "MARIA", REPARTICIONID: 400, ORDEN: 20 },
          ],
        };
      }
      if (url.startsWith("view/resumenSueldos")) {
        return {
          operacionOk: true,
          datos: [
            { IDREP: 400, ORDEN: 10, DOCUMENTO: 1001, NETO: 120000 },
            { IDREP: 400, ORDEN: 20, DOCUMENTO: 1002, NETO: -5400 },
          ],
        };
      }
      if (url === "persona") {
        return {
          operacionOk: true,
          datos: [
            { ID: 10, DOCUMENTO: 1001, CBU: CBU_VALIDO_1 },
            { ID: 20, DOCUMENTO: 1002, CBU: CBU_VALIDO_2 },
          ],
        };
      }
      return { operacionOk: true, datos: [] };
    });

    const estado = useValidacionPreAcreditacion({
      obtenerContexto: () => ({
        periodo: "04/2025",
        tipoliq: 1,
        nroadi: 0,
        esLey: 0,
        clavesBloqueadas: [],
        serverIdRep: 400,
      }),
    });

    await flushPromises();

    expect(estado.cuentasValidas.value).toBe(true);
    expect(estado.totalNetosNegativos.value).toBe(1);
    expect(estado.tieneNetosNegativos.value).toBe(true);
    expect(estado.puedeGenerar.value).toBe(false);

    // Al otorgar consentimiento explícito -> se habilita
    estado.consienteNetosNegativos.value = true;
    expect(estado.puedeGenerar.value).toBe(true);

    // Al revalidar -> el consentimiento se reinicia automáticamente
    await estado.revalidar();
    expect(estado.consienteNetosNegativos.value).toBe(false);
    expect(estado.puedeGenerar.value).toBe(false);
  });

  it("excluye cargos bloqueados del control de CBU y destraba automáticamente la acreditación", async () => {
    mockLeerDatos.mockImplementation(async (url) => {
      if (url.startsWith("view/liq")) {
        return {
          operacionOk: true,
          datos: [
            { PERSONAID: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", REPARTICIONID: 400, ORDEN: 10, NETO: 150000 },
            { PERSONAID: 20, DOCUMENTO: 1002, APELLIDO: "SIN_CBU", REPARTICIONID: 400, ORDEN: 20, NETO: 100000 },
          ],
        };
      }
      if (url === "persona") {
        return {
          operacionOk: true,
          datos: [
            { ID: 10, DOCUMENTO: 1001, CBU: CBU_VALIDO_1 },
            { ID: 20, DOCUMENTO: 1002, CBU: "" },
          ],
        };
      }
      return { operacionOk: true, datos: [] };
    });

    const clavesBloqueadas = ref([]);
    const estado = useValidacionPreAcreditacion({
      obtenerContexto: () => ({
        periodo: "04/2025",
        tipoliq: 1,
        nroadi: 0,
        esLey: 0,
        clavesBloqueadas: clavesBloqueadas.value,
        serverIdRep: 400,
      }),
    });

    await flushPromises();
    expect(estado.totalCbusInvalidos.value).toBe(1);
    expect(estado.puedeGenerar.value).toBe(false);

    // Al bloquear el cargo 400-20, la validación recalcula y destraba
    clavesBloqueadas.value = ["400-20"];
    await nextTick();
    await flushPromises();

    expect(estado.totalCbusInvalidos.value).toBe(0);
    expect(estado.totalBloqueadosOmitidos.value).toBe(1);
    expect(estado.puedeGenerar.value).toBe(true);
  });

  it("falla cerrado (fail-closed) cuando no hay liquidaciones o no se pueden consultar los CBU", async () => {
    mockLeerDatos.mockImplementation(async (url) => {
      if (url.startsWith("view/liq")) {
        return {
          operacionOk: true,
          datos: [
            { PERSONAID: 10, DOCUMENTO: 1001, APELLIDO: "PEREZ", REPARTICIONID: 400, ORDEN: 10, NETO: 150000 },
          ],
        };
      }
      // persona y view/personaLista sin campo CBU
      return { operacionOk: true, datos: [] };
    });

    const estado = useValidacionPreAcreditacion({
      obtenerContexto: () => ({
        periodo: "04/2025",
        tipoliq: 1,
        nroadi: 0,
        esLey: 0,
        clavesBloqueadas: [],
        serverIdRep: 400,
      }),
    });

    await flushPromises();
    expect(estado.errorConsulta.value).toContain("No se pudieron obtener los CBU");
    expect(estado.puedeGenerar.value).toBe(false);
  });
});
