import { ref, computed } from "vue";
import { validarAmbito, validarRegla } from "../services/validadorService.js";
import { exportarInconsistenciasExcel } from "../services/validacionExport.js";

/**
 * Composable Vue 3 para usar validaciones en cualquier pantalla del sistema.
 * @param {Object} [opciones={}] - { ambito: 'acreditaciones' | 'liquidaciones' | 'todos' }
 */
export function useValidaciones(opciones = {}) {
  const ambito = opciones.ambito || "todos";

  const validando = ref(false);
  const errorGeneral = ref(null);
  const resultados = ref([]);
  const ultimaEjecucion = ref(null);

  const resumen = computed(() => {
    let totalErrores = 0;
    let totalAdvertencias = 0;
    let totalInconsistencias = 0;
    let totalReglasValidas = 0;

    for (const res of resultados.value) {
      if (!res.ok) {
        if (res.nivel === "error") totalErrores++;
        else totalAdvertencias++;
        totalInconsistencias += res.totalInconsistencias || 0;
      } else {
        totalReglasValidas++;
      }
    }

    return {
      totalReglas: resultados.value.length,
      totalReglasValidas,
      totalErrores,
      totalAdvertencias,
      totalInconsistencias,
      tieneInconsistencias: totalInconsistencias > 0,
      tieneErrores: totalErrores > 0,
    };
  });

  const todasInconsistencias = computed(() => {
    const items = [];
    for (const r of resultados.value) {
      for (const inc of r.inconsistencias || []) {
        items.push({
          ...inc,
          codigoRegla: r.codigo,
          tituloRegla: r.titulo,
          nivelRegla: r.nivel,
        });
      }
    }
    return items;
  });

  async function ejecutarValidaciones(contexto = {}) {
    validando.value = true;
    errorGeneral.value = null;
    try {
      const res = await validarAmbito(ambito, contexto);
      resultados.value = res.resultados;
      ultimaEjecucion.value = new Date();
      return res;
    } catch (err) {
      errorGeneral.value = err.message || "Error al ejecutar validaciones";
      throw err;
    } finally {
      validando.value = false;
    }
  }

  async function ejecutarReglaIndividual(codigoOId, contexto = {}) {
    validando.value = true;
    try {
      const res = await validarRegla(codigoOId, contexto);
      // Actualizar en el array reactivo
      const idx = resultados.value.findIndex(
        (r) => r.codigo === res.codigo || r.id === res.id
      );
      if (idx >= 0) {
        resultados.value[idx] = res;
      } else {
        resultados.value.push(res);
      }
      return res;
    } finally {
      validando.value = false;
    }
  }

  function descargarExcel(store, codigoRegla = null) {
    if (!resultados.value.length) return null;
    return exportarInconsistenciasExcel(resultados.value, store, codigoRegla);
  }

  function limpiar() {
    resultados.value = [];
    errorGeneral.value = null;
    ultimaEjecucion.value = null;
  }

  return {
    ambito,
    validando,
    resultados,
    resumen,
    todasInconsistencias,
    errorGeneral,
    ultimaEjecucion,
    ejecutarValidaciones,
    ejecutarReglaIndividual,
    descargarExcel,
    limpiar,
  };
}
