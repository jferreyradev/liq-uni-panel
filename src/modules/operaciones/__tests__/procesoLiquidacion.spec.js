// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import { useFilterStore } from "@/stores/filterStore";

import {
  PASOS_PROCESO_LIQ,
  FASES_PROCESO,
  obtenerPasoPorId,
} from "../workflow/definicionProcesoLiq.js";
import {
  evaluarEstadoProceso,
  recolectarEvidenciaPeriodo,
  esProcesoRealmenteEnCurso,
} from "../workflow/evaluadorProcesoLiq.js";
import OperacionCambioPeriodo from "../components/OperacionCambioPeriodo.vue";
import GuiaProcesoLiquidacion from "../components/GuiaProcesoLiquidacion.vue";

const mockLeerDatos = vi.fn();
const mockEjecutarSP_SinEspera = vi.fn();

vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
  ejecutarSP_SinEspera: (...args) => mockEjecutarSP_SinEspera(...args),
  ejecutarSP: vi.fn(async () => ({ operacionOk: true, salida: 0 })),
}));

function evidenciaBase(overrides = {}) {
  return {
    contexto: {
      periodoMMYYYY: "04/2026",
      periodoIdNum: 202604,
      tipoliq: 1,
      nroadi: 0,
      ley: 0,
      filterString: "TipoLiquidacionId=1&GrupoAdicionalId=0&Periodo=01/04/2026",
      filterStringLey: "TipoLiquidacionId=1&GrupoAdicionalId=0&Ley=0&Periodo=01/04/2026",
      filterPeriodoString: "Periodo=01/04/2026",
    },
    periodoActivoOracle: "04/2026",
    coincidePeriodoActivo: true,
    hojas: { total: 0, abiertas: 0, cerradas: 0, anuladas: 0 },
    logs: [],
    procesosEnCurso: 0,
    liquidacion: { existe: false, cantidad: 0 },
    boletas: { existe: false, cantidad: 0 },
    acreditaciones: { existe: false, resumenCantidad: 0, archivoCantidad: 0 },
    ddjj: { existe: false, tieneResumen: false, liquidacionesVinculadas: 0 },
    ipsst: { existe: false, resumenCantidad: 0, archivoCantidad: 0 },
    validaciones: {
      ejecutadas: false,
      agentes: null,
      liquidaciones: null,
      acreditaciones: null,
    },
    ...overrides,
  };
}

describe("Proceso General de Liquidación — definición, evaluador y componentes", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();

    mockLeerDatos.mockImplementation(async (url) => {
      if (url.includes("view/periodo")) {
        return { operacionOk: true, datos: [{ PERIODO: "2026-04-01" }] };
      }
      if (url.includes("view/hojaNov")) {
        return { operacionOk: true, datos: [{ ID: 10, ESTADOHOJAID: 4 }] };
      }
      if (url.includes("view/logProcesos")) {
        return {
          operacionOk: true,
          datos: [
            {
              ID: 55,
              ESTADO: "FINALIZADO",
              PROCEDIMIENTO: "MOD_TRANS_NOV.PRINCIPAL",
              PARAMETROS: "Periodo: 04/2026",
            },
          ],
        };
      }
      if (url.includes("view/liq")) {
        return { operacionOk: true, datos: [{ ID: 1 }, { ID: 2 }] };
      }
      return { operacionOk: true, datos: [] };
    });

    mockEjecutarSP_SinEspera.mockResolvedValue({ salida: 0 });
  });

  describe("definicionProcesoLiq", () => {
    it("define los 11 pasos en orden estricto comenzando por cambio_periodo y sin dependencias hacia adelante", () => {
      expect(PASOS_PROCESO_LIQ).toHaveLength(11);
      expect(PASOS_PROCESO_LIQ[0].id).toBe("cambio_periodo");
      expect(PASOS_PROCESO_LIQ[0].orden).toBe(1);

      const fasesValidas = new Set(FASES_PROCESO.map((f) => f.id));
      const ordenesVistos = new Set();

      PASOS_PROCESO_LIQ.forEach((paso, idx) => {
        expect(paso.orden).toBe(idx + 1);
        expect(fasesValidas.has(paso.fase)).toBe(true);
        ordenesVistos.add(paso.id);

        for (const dep of paso.dependeDe || []) {
          const destino = obtenerPasoPorId(dep.pasoId);
          expect(destino).not.toBeNull();
          expect(destino.orden).toBeLessThan(paso.orden);
        }
      });
    });
  });

  describe("evaluarEstadoProceso", () => {
    it("bloquea boletas, acreditaciones, DDJJ, IPSST y reportes cuando todavía no existe liquidación", () => {
      const res = evaluarEstadoProceso(evidenciaBase());
      const porId = Object.fromEntries(res.pasos.map((p) => [p.id, p]));

      expect(porId.cambio_periodo.estado).toBe("completado");
      expect(porId.validacion_post_liq.estado).toBe("bloqueado");
      expect(porId.boletas.estado).toBe("bloqueado");
      expect(porId.acreditaciones.estado).toBe("bloqueado");
      expect(porId.ddjj_previsional.estado).toBe("bloqueado");
      expect(porId.ipsst.estado).toBe("bloqueado");
      expect(porId.reportes.estado).toBe("bloqueado");
    });

    it("marca advertencia en novedades y transformación si existen hojas abiertas", () => {
      const res = evaluarEstadoProceso(
        evidenciaBase({
          hojas: { total: 3, abiertas: 2, cerradas: 1, anuladas: 0 },
        })
      );
      const porId = Object.fromEntries(res.pasos.map((p) => [p.id, p]));

      expect(porId.novedades.estado).toBe("con_advertencias");
      expect(porId.novedades.alertas[0]).toContain("2 hoja(s)");
      expect(porId.transformacion.estado).toBe("con_advertencias");
    });

    it("no bloquea boletas ni pasos posteriores si liquidación ya existe pero arrastra advertencias recomendadas", () => {
      const res = evaluarEstadoProceso(
        evidenciaBase({
          hojas: { total: 2, abiertas: 1, cerradas: 1, anuladas: 0 },
          logs: [],
          liquidacion: { existe: true, cantidad: 180 },
        })
      );
      const porId = Object.fromEntries(res.pasos.map((p) => [p.id, p]));

      expect(porId.liquidacion.completado).toBe(true);
      expect(porId.liquidacion.estado).toBe("con_advertencias");

      expect(porId.boletas.bloqueos).toHaveLength(0);
      expect(porId.boletas.estado).not.toBe("bloqueado");
      expect(porId.acreditaciones.bloqueos).toHaveLength(0);
      expect(porId.acreditaciones.estado).not.toBe("bloqueado");
      expect(porId.ddjj_previsional.bloqueos).toHaveLength(0);
      expect(porId.validacion_post_liq.bloqueos).toHaveLength(0);
    });

    it("mantiene IPSST bloqueado sin DDJJ y lo habilita cuando existe DDJJ Previsional", () => {
      const sinDdjj = evaluarEstadoProceso(
        evidenciaBase({
          liquidacion: { existe: true, cantidad: 120 },
          ddjj: { existe: false, tieneResumen: false, liquidacionesVinculadas: 0 },
        })
      );
      const ipsstSin = sinDdjj.pasos.find((p) => p.id === "ipsst");
      expect(ipsstSin.estado).toBe("bloqueado");
      expect(ipsstSin.bloqueos[0].pasoId).toBe("ddjj_previsional");

      const conDdjj = evaluarEstadoProceso(
        evidenciaBase({
          liquidacion: { existe: true, cantidad: 120 },
          ddjj: { existe: true, tieneResumen: true, liquidacionesVinculadas: 2 },
        })
      );
      const ipsstCon = conDdjj.pasos.find((p) => p.id === "ipsst");
      expect(ipsstCon.estado).toBe("disponible");
      expect(ipsstCon.bloqueos).toHaveLength(0);
    });

    it("reporta 100% de avance y todas las salidas disponibles cuando el ciclo está completo", () => {
      const completo = evaluarEstadoProceso(
        evidenciaBase({
          hojas: { total: 2, abiertas: 0, cerradas: 2, anuladas: 0 },
          logs: [
            {
              ID: 99,
              ESTADO: "FINALIZADO",
              PROCEDIMIENTO: "MOD_TRANS_NOV.PRINCIPAL",
              PARAMETROS: "Periodo: 04/2026",
            },
          ],
          liquidacion: { existe: true, cantidad: 250 },
          boletas: { existe: true, cantidad: 250 },
          acreditaciones: { existe: true, resumenCantidad: 1, archivoCantidad: 248 },
          ddjj: { existe: true, tieneResumen: true, liquidacionesVinculadas: 1 },
          ipsst: { existe: true, resumenCantidad: 250, archivoCantidad: 250 },
          validaciones: {
            ejecutadas: true,
            agentes: { totalReglas: 1, totalReglasValidas: 1, totalErrores: 0, totalAdvertencias: 0, totalInconsistencias: 0 },
            liquidaciones: { totalReglas: 2, totalReglasValidas: 2, totalErrores: 0, totalAdvertencias: 0, totalInconsistencias: 0 },
            acreditaciones: { totalReglas: 1, totalReglasValidas: 1, totalErrores: 0, totalAdvertencias: 0, totalInconsistencias: 0 },
          },
        })
      );

      expect(completo.progreso.porcentaje).toBe(100);
      expect(completo.progreso.completados).toBe(11);
      expect(completo.proximoPaso).toBeNull();
      expect(completo.resumenSalidas.every((s) => s.disponible)).toBe(true);
    });
  });

  describe("recolectarEvidenciaPeriodo", () => {
    it("consulta las vistas reales del período en paralelo y tolera vistas vacías o fallidas", async () => {
      const ev = await recolectarEvidenciaPeriodo({
        month: "04",
        year: 2026,
        tipoliq: 1,
        nroadi: 0,
        ley: 0,
      });

      expect(ev.periodoActivoOracle).toBe("04/2026");
      expect(ev.coincidePeriodoActivo).toBe(true);
      expect(ev.hojas.cerradas).toBe(1);
      expect(ev.liquidacion.existe).toBe(true);
      expect(ev.liquidacion.cantidad).toBe(2);
    });
  });

  describe("OperacionCambioPeriodo", () => {
    it("descarta procesos viejos (>2h) o con FIN en esProcesoRealmenteEnCurso", () => {
      const ahora = new Date(2026, 3, 10, 12, 0, 0).getTime();
      expect(
        esProcesoRealmenteEnCurso(
          { ESTADO: "EN EJECUCION", INICIO: "10/04/2026 11:30:00", FIN: "" },
          ahora
        )
      ).toBe(true);
      expect(
        esProcesoRealmenteEnCurso(
          { ESTADO: "EN EJECUCION", INICIO: "10/04/2026 11:30:00", FIN: "10/04/2026 11:32:00" },
          ahora
        )
      ).toBe(false);
      expect(
        esProcesoRealmenteEnCurso(
          { ESTADO: "EN EJECUCION", INICIO: "01/03/2026 10:00:00", FIN: "" },
          ahora
        )
      ).toBe(false);
    });

    it("lee el período activo, sugiere el mes siguiente e invoca sp/cambioPeriodo al confirmar", async () => {
      const wrapper = mount(OperacionCambioPeriodo, {
        props: {
          procesosEnCurso: 2,
          procesosEnCursoDetalle: [
            { id: 12, procedimiento: "sp/liq", inicio: "10/04/2026 11:50:00", estado: "EN CURSO" },
          ],
        },
      });
      await flushPromises();

      expect(wrapper.vm.periodoActivo).toBe("04/2026");
      expect(wrapper.vm.nuevoPeriodo).toBe("05/2026");

      // Aun con aviso de procesos en curso, el botón NO queda bloqueado
      const btnEjecutar = wrapper
        .findAll("button")
        .find((b) => b.text().includes("Ejecutar Cambio de Período"));
      expect(btnEjecutar.attributes("disabled")).toBeUndefined();

      await wrapper.vm.ejecutarCambioPeriodo();
      await flushPromises();

      const filterStore = useFilterStore();
      expect(filterStore.month).toBe("05");
      expect(filterStore.year).toBe(2026);
      expect(filterStore.periodoString).toBe("Mayo - 2026");

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/cambioPeriodo",
        expect.objectContaining({
          Periodo: expect.any(String),
          Rep: 0,
          GrupoRep: 1,
        })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });

    it("envía Rep: 0 y GrupoRep: 1 por defecto en Tafí Viejo (400/401) y permite filtrar por 401", async () => {
      const filterStore = useFilterStore();
      filterStore.serverConfig = { IDREP: 400, DESCRIPCION: "MUNICIPALIDAD DE TAFI VIEJO" };

      const wrapper = mount(OperacionCambioPeriodo);
      await flushPromises();

      expect(wrapper.vm.opcionesReparticion.map((o) => o.value)).toEqual([0, 400, 401]);
      expect(wrapper.vm.repSeleccionada).toBe(0);

      await wrapper.vm.ejecutarCambioPeriodo();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/cambioPeriodo",
        expect.objectContaining({
          Rep: 0,
          GrupoRep: 1,
        })
      );

      wrapper.vm.repSeleccionada = 401;
      await wrapper.vm.ejecutarCambioPeriodo();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/cambioPeriodo",
        expect.objectContaining({
          Rep: 401,
          GrupoRep: 0,
        })
      );
    });
  });

  describe("GuiaProcesoLiquidacion", () => {
    it("renderiza los 11 pasos ordenados y emite ir-a-tab al pulsar una acción de pestaña", async () => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: "/", component: { template: "<div />" } },
          { path: "/hojas", component: { template: "<div />" } },
          { path: "/validaciones", component: { template: "<div />" } },
          { path: "/panel", component: { template: "<div />" } },
          { path: "/boletas", component: { template: "<div />" } },
          { path: "/acredit", component: { template: "<div />" } },
          { path: "/prevision", component: { template: "<div />" } },
          { path: "/ipsst", component: { template: "<div />" } },
          { path: "/repo", component: { template: "<div />" } },
        ],
      });

      const evaluado = evaluarEstadoProceso(evidenciaBase());
      const wrapper = mount(GuiaProcesoLiquidacion, {
        props: {
          pasos: evaluado.pasos,
          progreso: evaluado.progreso,
          proximoPaso: evaluado.proximoPaso,
          resumenSalidas: evaluado.resumenSalidas,
          periodoActivoOracle: evaluado.periodoActivoOracle,
          coincidePeriodoActivo: evaluado.coincidePeriodoActivo,
        },
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Cambio / Apertura de Período");
      expect(wrapper.text()).toContain("Transformación de Novedades");
      expect(wrapper.text()).toContain("Archivo IPSST (Obra Social)");
      expect(wrapper.text()).toContain("Salidas Disponibles de la Liquidación");

      const btnCambio = wrapper
        .findAll("button")
        .find((b) => b.text().includes("Ir a Cambio de Período"));
      expect(btnCambio).toBeDefined();
      await btnCambio.trigger("click");
      expect(wrapper.emitted("ir-a-tab")?.[0]).toEqual(["periodo"]);
    });
  });
});
