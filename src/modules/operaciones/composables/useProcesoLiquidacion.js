import { ref, computed, onUnmounted } from "vue";
import { useFilterStore } from "@/stores/filterStore";
import { PASOS_PROCESO_LIQ } from "../workflow/definicionProcesoLiq.js";
import {
  recolectarEvidenciaPeriodo,
  evaluarEstadoProceso,
} from "../workflow/evaluadorProcesoLiq.js";

/**
 * Composable reactivo que orquesta la evaluación del Proceso General de Liquidación
 * contra las vistas de Oracle y el motor de validaciones, respetando cancelación
 * mediante AbortController cuando el usuario cambia de período/tipo/adicional/ley.
 */
export function useProcesoLiquidacion() {
  const filterStore = useFilterStore();

  const evaluando = ref(false);
  const evaluandoValidaciones = ref(false);
  const error = ref(null);
  const ultimaActualizacion = ref(null);
  const evidencia = ref(null);
  const resultado = ref({
    pasos: PASOS_PROCESO_LIQ.map((p) => ({
      ...p,
      estado: "disponible",
      completado: false,
      ultimoLog: null,
      estadoLog: null,
      precondicionesEvaluadas: [],
      bloqueos: [],
      alertas: [],
      resumenEvidencia: "Pendiente de verificación",
    })),
    progreso: { completados: 0, total: PASOS_PROCESO_LIQ.length, porcentaje: 0 },
    proximoPaso: PASOS_PROCESO_LIQ[0] || null,
    resumenSalidas: [],
    periodoActivoOracle: "",
    coincidePeriodoActivo: false,
    procesosEnCurso: 0,
    procesosEnCursoDetalle: [],
  });

  let controllerActivo = null;

  async function verificarProceso({ incluirValidaciones = false } = {}) {
    if (controllerActivo) {
      controllerActivo.abort();
    }
    controllerActivo = new AbortController();
    const { signal } = controllerActivo;

    evaluando.value = true;
    if (incluirValidaciones) evaluandoValidaciones.value = true;
    error.value = null;

    try {
      const ev = await recolectarEvidenciaPeriodo(
        {
          month: filterStore.month,
          year: filterStore.year,
          tipoliq: filterStore.tipoliq,
          nroadi: filterStore.nroadi,
          ley: filterStore.ley,
          filterString: filterStore.filterString,
          filterStringLey: filterStore.filterStringLey,
          filterPeriodoString: filterStore.filterPeriodoString,
          store: filterStore,
        },
        { signal, incluirValidaciones }
      );

      if (signal.aborted) return resultado.value;

      evidencia.value = ev;
      resultado.value = evaluarEstadoProceso(ev, PASOS_PROCESO_LIQ);
      ultimaActualizacion.value = new Date().toLocaleTimeString("es-AR", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      return resultado.value;
    } catch (err) {
      if (err?.name === "AbortError") return resultado.value;
      error.value = err?.message || "No se pudo verificar el estado del proceso de liquidación.";
      return resultado.value;
    } finally {
      if (!signal.aborted) {
        evaluando.value = false;
        evaluandoValidaciones.value = false;
      }
    }
  }

  function ejecutarValidacionesDelCiclo() {
    return verificarProceso({ incluirValidaciones: true });
  }

  function obtenerEstadoPaso(pasoId) {
    return resultado.value.pasos.find((p) => p.id === pasoId) || null;
  }

  onUnmounted(() => {
    if (controllerActivo) {
      controllerActivo.abort();
      controllerActivo = null;
    }
  });

  return {
    evaluando,
    evaluandoValidaciones,
    error,
    ultimaActualizacion,
    evidencia,
    resultado,
    pasos: computed(() => resultado.value.pasos),
    progreso: computed(() => resultado.value.progreso),
    proximoPaso: computed(() => resultado.value.proximoPaso),
    resumenSalidas: computed(() => resultado.value.resumenSalidas),
    periodoActivoOracle: computed(() => resultado.value.periodoActivoOracle),
    coincidePeriodoActivo: computed(() => resultado.value.coincidePeriodoActivo),
    procesosEnCurso: computed(() => resultado.value.procesosEnCurso),
    procesosEnCursoDetalle: computed(() => resultado.value.procesosEnCursoDetalle || []),
    verificarProceso,
    ejecutarValidacionesDelCiclo,
    obtenerEstadoPaso,
  };
}
