import { ref, computed, watch, onUnmounted, getCurrentInstance } from "vue";
import { leerDatos } from "@/shared/services/apiService";
import { reglaCbusAcreditacion } from "@/modules/validaciones/rules/reglaCbusAcreditacion.js";
import { reglaNetosNegativos } from "@/modules/validaciones/rules/reglaNetosNegativos.js";

function parsePeriodoMMYYYY(valor) {
  const m = /^(\d{2})\/(\d{4})$/.exec(String(valor || "").trim());
  if (!m) return null;
  const mes = Number(m[1]);
  const anio = Number(m[2]);
  if (mes < 1 || mes > 12 || anio < 1900) return null;
  return {
    mm: m[1],
    yyyy: m[2],
    dmy: `01/${m[1]}/${m[2]}`,
  };
}

function tieneNetoEnFilas(rows = []) {
  return Array.isArray(rows) && rows.some((r) => {
    const raw = r?.NETO ?? r?.Neto ?? r?.neto;
    return raw !== undefined && raw !== null && raw !== "" && Number.isFinite(Number(raw));
  });
}

/**
 * Composable de validación previa obligatoria antes de ejecutar `sp/generaArchivoAcred`.
 *
 * - Cuentas bancarias (CBU): bloqueo estricto (fail-closed) si falta CBU, tiene formato
 *   o dígito verificador inválido, no hay liquidaciones o falla la consulta a la API.
 *   Excluye cargos ya bloqueados para la modalidad activa y cargos con NETO <= 0.
 * - Netos negativos (NETO < 0): permite avanzar solo con consentimiento explícito
 *   (`consienteNetosNegativos`), que se reinicia ante cualquier cambio de contexto o revalidación.
 *
 * @param {Object} opciones
 * @param {Function} opciones.obtenerContexto - () => ({ periodo, tipoliq, nroadi, esLey, clavesBloqueadas, serverIdRep })
 */
export function useValidacionPreAcreditacion(opciones = {}) {
  const obtenerContexto =
    typeof opciones.obtenerContexto === "function" ? opciones.obtenerContexto : () => ({});

  const validando = ref(false);
  const validado = ref(false);
  const errorConsulta = ref(null);
  const ultimaValidacion = ref(null);

  const totalLiquidaciones = ref(0);
  const totalAcreditables = ref(0);
  const totalBloqueadosOmitidos = ref(0);
  const totalCbusInvalidos = ref(0);
  const totalNetosNegativos = ref(0);
  const totalNetosCero = ref(0);
  const resultadosValidacion = ref([]);
  const consienteNetosNegativos = ref(false);

  let requestId = 0;
  let controllerActivo = null;

  const cuentasValidas = computed(
    () =>
      validado.value &&
      !errorConsulta.value &&
      totalLiquidaciones.value > 0 &&
      totalCbusInvalidos.value === 0
  );

  const tieneNetosNegativos = computed(() => totalNetosNegativos.value > 0);

  const puedeGenerar = computed(
    () =>
      !validando.value &&
      cuentasValidas.value &&
      (!tieneNetosNegativos.value || consienteNetosNegativos.value)
  );

  const totalHallazgos = computed(
    () => totalCbusInvalidos.value + totalNetosNegativos.value
  );

  function resetearResultados() {
    totalLiquidaciones.value = 0;
    totalAcreditables.value = 0;
    totalBloqueadosOmitidos.value = 0;
    totalCbusInvalidos.value = 0;
    totalNetosNegativos.value = 0;
    totalNetosCero.value = 0;
    resultadosValidacion.value = [];
  }

  async function revalidar() {
    const ctx = obtenerContexto() || {};
    const parsed = parsePeriodoMMYYYY(ctx.periodo);

    if (controllerActivo) {
      controllerActivo.abort();
      controllerActivo = null;
    }

    consienteNetosNegativos.value = false;

    if (!parsed) {
      validando.value = false;
      validado.value = false;
      errorConsulta.value = null;
      resetearResultados();
      return null;
    }

    const myReqId = ++requestId;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    controllerActivo = controller;
    const signal = controller?.signal;

    const tipoliq = Number(ctx.tipoliq) || 1;
    const nroadi = Number(ctx.nroadi) || 0;
    const esLey = Number(ctx.esLey) === 1 ? 1 : 0;
    const serverIdRep = Number(ctx.serverIdRep) || 400;
    const clavesBloqueadas = Array.isArray(ctx.clavesBloqueadas) ? ctx.clavesBloqueadas : [];

    const filterString = `TipoLiquidacionId=${tipoliq}&GrupoAdicionalId=${nroadi}&Periodo=${parsed.dmy}`;
    const filterStringLey = `TipoLiquidacionId=${tipoliq}&GrupoAdicionalId=${nroadi}&Ley=${esLey}&Periodo=${parsed.dmy}`;

    validando.value = true;
    errorConsulta.value = null;

    try {
      const opts = signal ? { signal } : {};
      const resLiq = await leerDatos(`view/liq?${filterString}`, opts);
      if (myReqId !== requestId) return null;

      if (!resLiq?.operacionOk) {
        resetearResultados();
        errorConsulta.value =
          resLiq?.errmsg || "No se pudo consultar la nómina liquidada del período (view/liq).";
        validado.value = true;
        return null;
      }

      const liquidaciones = Array.isArray(resLiq.datos) ? resLiq.datos : [];
      totalLiquidaciones.value = liquidaciones.length;

      if (liquidaciones.length === 0) {
        totalAcreditables.value = 0;
        totalBloqueadosOmitidos.value = 0;
        totalCbusInvalidos.value = 0;
        totalNetosNegativos.value = 0;
        totalNetosCero.value = 0;
        resultadosValidacion.value = [];
        validado.value = true;
        ultimaValidacion.value = new Date();
        return {
          totalLiquidaciones: 0,
          totalCbusInvalidos: 0,
          totalNetosNegativos: 0,
        };
      }

      // Enriquecer netos una sola vez si view/liq no trae columna NETO
      let resumenSueldos = [];
      if (!tieneNetoEnFilas(liquidaciones)) {
        const resSueldos = await leerDatos(`view/resumenSueldos?${filterString}`, opts);
        if (myReqId !== requestId) return null;
        if (resSueldos?.operacionOk && Array.isArray(resSueldos.datos) && resSueldos.datos.length > 0) {
          resumenSueldos = resSueldos.datos;
        } else {
          const resResumenLiq = await leerDatos(`repo/resumenLiq?${filterString}`, opts);
          if (myReqId !== requestId) return null;
          if (resResumenLiq?.operacionOk && Array.isArray(resResumenLiq.datos)) {
            resumenSueldos = resResumenLiq.datos;
          }
        }
      }

      const contextoReglas = {
        store: {
          filterString,
          filterStringLey,
          periodoDMY: parsed.dmy,
          tipoliq,
          nroadi,
          ley: esLey,
          serverIdRep,
        },
        queryStr: filterString,
        queryStrLey: filterStringLey,
        preAcreditacion: true,
        liquidaciones,
        resumenSueldos,
        clavesBloqueadas,
        signal,
      };

      const [resCbu, resNetos] = await Promise.all([
        reglaCbusAcreditacion.ejecutar(contextoReglas),
        reglaNetosNegativos.ejecutar(contextoReglas),
      ]);
      if (myReqId !== requestId) return null;

      const cbuError = resCbu?.errorEjecucion || null;
      const inconsistenciasCbu = Array.isArray(resCbu?.inconsistencias) ? resCbu.inconsistencias : [];
      const inconsistenciasNetosTodas = Array.isArray(resNetos?.inconsistencias)
        ? resNetos.inconsistencias
        : [];
      const inconsistenciasNetosNegativos = inconsistenciasNetosTodas.filter(
        (x) => x.esNegativo || Number(x.neto) < 0
      );
      const cantidadCero = inconsistenciasNetosTodas.filter(
        (x) => !x.esNegativo && Number(x.neto) === 0
      ).length;

      errorConsulta.value = cbuError;
      totalAcreditables.value = Number(resCbu?.totalEvaluados) || 0;
      totalBloqueadosOmitidos.value = Number(resCbu?.totalBloqueadosOmitidos) || 0;
      totalCbusInvalidos.value = inconsistenciasCbu.length;
      totalNetosNegativos.value = inconsistenciasNetosNegativos.length;
      totalNetosCero.value = cantidadCero;

      resultadosValidacion.value = [
        {
          codigo: reglaCbusAcreditacion.codigo,
          id: reglaCbusAcreditacion.id,
          titulo: reglaCbusAcreditacion.titulo,
          ambito: reglaCbusAcreditacion.ambito,
          nivel: "error",
          descripcion: reglaCbusAcreditacion.descripcion,
          sugerencia: reglaCbusAcreditacion.sugerencia,
          rutaSugerida: reglaCbusAcreditacion.rutaSugerida,
          ok: !cbuError && inconsistenciasCbu.length === 0,
          inconsistencias: inconsistenciasCbu,
          totalInconsistencias: inconsistenciasCbu.length,
          errorEjecucion: cbuError,
        },
        {
          codigo: reglaNetosNegativos.codigo,
          id: reglaNetosNegativos.id,
          titulo: "Netos Negativos (< $0)",
          ambito: reglaNetosNegativos.ambito,
          nivel: "warning",
          descripcion: "Agentes liquidados con importe neto menor a $0 (requieren consentimiento para acreditar).",
          sugerencia: reglaNetosNegativos.sugerencia,
          rutaSugerida: reglaNetosNegativos.rutaSugerida,
          ok: inconsistenciasNetosNegativos.length === 0,
          inconsistencias: inconsistenciasNetosNegativos,
          totalInconsistencias: inconsistenciasNetosNegativos.length,
          errorEjecucion: null,
        },
      ];

      validado.value = true;
      ultimaValidacion.value = new Date();

      return {
        totalLiquidaciones: totalLiquidaciones.value,
        totalAcreditables: totalAcreditables.value,
        totalCbusInvalidos: totalCbusInvalidos.value,
        totalNetosNegativos: totalNetosNegativos.value,
      };
    } catch (err) {
      if (myReqId !== requestId) return null;
      resetearResultados();
      errorConsulta.value =
        err?.message || "Error al validar las cuentas bancarias y netos antes de acreditar.";
      validado.value = true;
      return null;
    } finally {
      if (myReqId === requestId) {
        validando.value = false;
      }
    }
  }

  // Revalidar automáticamente cuando cambia período, tipo, adicional, ley o los bloqueos confirmados
  if (typeof opciones.obtenerContexto === "function") {
    watch(
      () => {
        const ctx = obtenerContexto() || {};
        const claves = Array.isArray(ctx.clavesBloqueadas)
          ? [...ctx.clavesBloqueadas].sort().join(",")
          : "";
        return `${String(ctx.periodo || "").trim()}|${Number(ctx.tipoliq) || 1}|${Number(ctx.nroadi) || 0}|${Number(ctx.esLey) === 1 ? 1 : 0}|${claves}`;
      },
      () => {
        revalidar();
      },
      { immediate: true }
    );
  }

  if (getCurrentInstance()) {
    onUnmounted(() => {
      if (controllerActivo) {
        controllerActivo.abort();
        controllerActivo = null;
      }
    });
  }

  return {
    validando,
    validado,
    errorConsulta,
    ultimaValidacion,
    totalLiquidaciones,
    totalAcreditables,
    totalBloqueadosOmitidos,
    totalCbusInvalidos,
    totalNetosNegativos,
    totalNetosCero,
    totalHallazgos,
    resultadosValidacion,
    consienteNetosNegativos,
    cuentasValidas,
    tieneNetosNegativos,
    puedeGenerar,
    revalidar,
  };
}
