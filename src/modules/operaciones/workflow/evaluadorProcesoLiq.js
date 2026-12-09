import { leerDatos } from "@/shared/services/apiService";
import { getVto, getPeriodoFromMMYYYY } from "@/utils/formatos";
import { calcularPeriodoId } from "@/composables/useDDJJStatus";
import { validarAmbito } from "@/modules/validaciones/services/validadorService.js";
import { PASOS_PROCESO_LIQ } from "./definicionProcesoLiq.js";

/**
 * Busca en los registros de `view/logProcesos` la corrida más reciente que coincida
 * con los patrones de un procedimiento y, opcionalmente, con el período MM/AAAA.
 */
export function buscarUltimoProcesoEnLog(logs, patrones = [], periodoMMYYYY = "") {
  if (!Array.isArray(logs) || logs.length === 0 || !Array.isArray(patrones) || patrones.length === 0) {
    return null;
  }

  const patronesUpper = patrones.map((p) => String(p).toUpperCase());
  const periodoNorm = String(periodoMMYYYY || "").trim();

  const coincidentes = logs.filter((row) => {
    const proc = String(row?.PROCEDIMIENTO || row?.Procedimiento || "").toUpperCase();
    return patronesUpper.some((pat) => proc.includes(pat));
  });

  if (coincidentes.length === 0) return null;

  if (periodoNorm) {
    const delPeriodo = coincidentes.find((row) => {
      const params = String(row?.PARAMETROS || row?.Parametros || "");
      return params.includes(periodoNorm);
    });
    if (delPeriodo) return delPeriodo;
  }

  return coincidentes[0];
}

export function clasificarEstadoLog(estadoRaw) {
  const st = String(estadoRaw || "").toUpperCase().trim();
  if (!st) return "desconocido";
  if (st.includes("EJEC") || st.includes("CURSO") || st.includes("PEND")) return "en_ejecucion";
  if (st.includes("ERROR") || st.includes("FALL") || st.includes("ABORT")) return "error";
  if (st.includes("FIN") || st.includes("OK") || st.includes("TERMINAD")) return "finalizado";
  return "desconocido";
}

const VENTANA_PROCESO_ACTIVO_MS = 2 * 60 * 60 * 1000; // 2 horas

export function parsearFechaLog(valor) {
  if (!valor) return null;
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) return valor.getTime();
  const s = String(valor).trim();
  if (!s) return null;

  // Formato DD/MM/YYYY [HH:mm[:ss]]
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (dmy) {
    const dt = new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      Number(dmy[4] || 0),
      Number(dmy[5] || 0),
      Number(dmy[6] || 0)
    );
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }

  // Formato ISO (YYYY-MM-DD...)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const ts = Date.parse(s);
    return Number.isNaN(ts) ? null : ts;
  }

  return null;
}

/**
 * Determina si una fila de `view/logProcesos` corresponde a un proceso realmente activo
 * (descarta filas que ya tienen FIN o registros históricos colgados de más de 2 horas).
 */
export function esProcesoRealmenteEnCurso(row, ahoraMs = Date.now()) {
  if (!row || clasificarEstadoLog(row?.ESTADO ?? row?.Estado) !== "en_ejecucion") {
    return false;
  }
  const fin = String(row?.FIN ?? row?.Fin ?? "").trim();
  if (fin && fin !== "-" && fin.toLowerCase() !== "null") {
    return false;
  }
  const inicioMs = parsearFechaLog(row?.INICIO ?? row?.Inicio);
  if (inicioMs !== null && ahoraMs - inicioMs > VENTANA_PROCESO_ACTIVO_MS) {
    return false;
  }
  return true;
}

function extraerLista(settledResult) {
  if (!settledResult || settledResult.status !== "fulfilled") return [];
  const res = settledResult.value;
  if (!res || !res.operacionOk || !Array.isArray(res.datos)) return [];
  return res.datos;
}

/**
 * Recolecta en paralelo la evidencia real en BD para el contexto actual del filtro
 * (período, tipo de liquidación, adicional y ley) usando la fachada `apiService`.
 *
 * @param {Object} contexto
 * @param {Object} [opciones]
 * @param {AbortSignal} [opciones.signal]
 * @param {boolean} [opciones.incluirValidaciones=false]
 */
export async function recolectarEvidenciaPeriodo(contexto, { signal, incluirValidaciones = false } = {}) {
  const month = String(Number(contexto.month) || new Date().getMonth() + 1).padStart(2, "0");
  const year = Number(contexto.year) || new Date().getFullYear();
  const periodoMMYYYY = `${month}/${year}`;
  const periodoIdNum = calcularPeriodoId(periodoMMYYYY);
  const periodoAPI = getPeriodoFromMMYYYY(periodoMMYYYY);
  const tipoliq = Number(contexto.tipoliq) || 1;
  const nroadi = Number(contexto.nroadi) || 0;
  const ley = Number(contexto.ley) === 1 ? 1 : 0;

  const filterString =
    contexto.filterString ||
    `TipoLiquidacionId=${tipoliq}&GrupoAdicionalId=${nroadi}&Periodo=01/${month}/${year}`;
  const filterStringLey =
    contexto.filterStringLey ||
    `TipoLiquidacionId=${tipoliq}&GrupoAdicionalId=${nroadi}&Ley=${ley}&Periodo=01/${month}/${year}`;
  const filterPeriodoString =
    contexto.filterPeriodoString || `Periodo=01/${month}/${year}`;

  const opts = signal ? { signal } : {};

  const [
    resPeriodo,
    resHojas,
    resLogs,
    resLiq,
    resBoletas,
    resResumenAcred,
    resArchivoAcred,
    resDdjjResumen,
    resDdjjLiqs,
    resResumenIpsst,
    resArchivoIpsst,
  ] = await Promise.allSettled([
    leerDatos("view/periodo", { query: { Activo: 1 }, ...opts }),
    leerDatos(`view/hojaNov?PeriodoId=${periodoAPI}&TipoLiquidacionId=${tipoliq}`, opts),
    leerDatos('view/logProcesos?sort={"Id":"DESC"}', opts),
    leerDatos(`view/liq?${filterString}`, opts),
    leerDatos(`view/boletas?${filterString}`, opts),
    leerDatos(`view/resumenAcred?${filterStringLey}`, opts),
    leerDatos(`view/archivoAcred?${filterStringLey}`, opts),
    periodoIdNum ? leerDatos(`djPrevResumenDJ?Id=${periodoIdNum}`, opts) : Promise.resolve({ operacionOk: false, datos: [] }),
    leerDatos(`view/djPrevLiqsPeriodoDJ?PeriodoDJ=${periodoAPI}`, opts),
    leerDatos(`view/resumenIPSST?${filterPeriodoString}`, opts),
    leerDatos(`view/archivoIPSST?${filterPeriodoString}`, opts),
  ]);

  const periodosActivos = extraerLista(resPeriodo);
  const periodoActivoOracle = periodosActivos[0]?.PERIODO
    ? getVto(periodosActivos[0].PERIODO)
    : "";

  const hojas = extraerLista(resHojas);
  const hojasAbiertas = hojas.filter((h) => [1, 2, 3].includes(Number(h?.ESTADOHOJAID ?? h?.EstadoHojaId)));
  const hojasCerradas = hojas.filter((h) => [4, 5].includes(Number(h?.ESTADOHOJAID ?? h?.EstadoHojaId)));
  const hojasAnuladas = hojas.filter((h) => Number(h?.ESTADOHOJAID ?? h?.EstadoHojaId) === 6);

  const logs = extraerLista(resLogs);
  const procesosEnCursoLista = logs
    .filter((l) => esProcesoRealmenteEnCurso(l))
    .map((l) => ({
      id: l?.ID ?? l?.Id ?? "",
      procedimiento: l?.PROCEDIMIENTO ?? l?.Procedimiento ?? "Proceso",
      inicio: l?.INICIO ?? l?.Inicio ?? "",
      estado: l?.ESTADO ?? l?.Estado ?? "EN CURSO",
    }));

  const liqs = extraerLista(resLiq);
  const boletas = extraerLista(resBoletas);
  const resumenAcred = extraerLista(resResumenAcred);
  const archivoAcred = extraerLista(resArchivoAcred);
  const ddjjResumen = extraerLista(resDdjjResumen);
  const ddjjLiqs = extraerLista(resDdjjLiqs);
  const resumenIpsst = extraerLista(resResumenIpsst);
  const archivoIpsst = extraerLista(resArchivoIpsst);

  let validaciones = {
    ejecutadas: false,
    agentes: null,
    liquidaciones: null,
    acreditaciones: null,
  };

  if (incluirValidaciones) {
    const valCtx = {
      store: contexto.store || {
        filterString,
        filterStringLey,
        filterPeriodoString,
        periodoDMY: `01/${month}/${year}`,
      },
      queryStr: filterString,
      queryStrLey: filterStringLey,
    };

    const [valAg, valLiq, valAc] = await Promise.allSettled([
      validarAmbito("agentes", valCtx),
      validarAmbito("liquidaciones", valCtx),
      validarAmbito("acreditaciones", valCtx),
    ]);

    validaciones = {
      ejecutadas: true,
      agentes: valAg.status === "fulfilled" ? valAg.value : null,
      liquidaciones: valLiq.status === "fulfilled" ? valLiq.value : null,
      acreditaciones: valAc.status === "fulfilled" ? valAc.value : null,
    };
  }

  return {
    contexto: {
      periodoMMYYYY,
      periodoIdNum,
      tipoliq,
      nroadi,
      ley,
      filterString,
      filterStringLey,
      filterPeriodoString,
    },
    periodoActivoOracle,
    coincidePeriodoActivo: Boolean(periodoActivoOracle && periodoActivoOracle === periodoMMYYYY),
    hojas: {
      total: hojas.length,
      abiertas: hojasAbiertas.length,
      cerradas: hojasCerradas.length,
      anuladas: hojasAnuladas.length,
    },
    logs,
    procesosEnCurso: procesosEnCursoLista.length,
    procesosEnCursoDetalle: procesosEnCursoLista,
    liquidacion: {
      existe: liqs.length > 0,
      cantidad: liqs.length,
    },
    boletas: {
      existe: boletas.length > 0,
      cantidad: boletas.length,
    },
    acreditaciones: {
      existe: resumenAcred.length > 0 || archivoAcred.length > 0,
      resumenCantidad: resumenAcred.length,
      archivoCantidad: archivoAcred.length,
    },
    ddjj: {
      existe: ddjjResumen.length > 0 || ddjjLiqs.length > 0,
      tieneResumen: ddjjResumen.length > 0,
      liquidacionesVinculadas: ddjjLiqs.length,
    },
    ipsst: {
      existe: resumenIpsst.length > 0 || archivoIpsst.length > 0,
      resumenCantidad: resumenIpsst.length,
      archivoCantidad: archivoIpsst.length,
    },
    validaciones,
  };
}

/**
 * Función pura que evalúa el estado de cada uno de los 11 pasos a partir de la
 * evidencia recolectada, aplicando reglas de precondiciones obligatorias y recomendadas.
 */
export function evaluarEstadoProceso(evidencia, definicion = PASOS_PROCESO_LIQ) {
  const periodoSel = evidencia?.contexto?.periodoMMYYYY || "";
  const logs = evidencia?.logs || [];

  const estadoPorId = new Map();
  const pasosEvaluados = [];

  for (const paso of definicion) {
    const ultimoLog = paso.patronLog
      ? buscarUltimoProcesoEnLog(logs, paso.patronLog, periodoSel)
      : null;
    const rawEstadoLog = ultimoLog ? clasificarEstadoLog(ultimoLog?.ESTADO ?? ultimoLog?.Estado) : null;
    const estadoLog =
      rawEstadoLog === "en_ejecucion" && !esProcesoRealmenteEnCurso(ultimoLog)
        ? "desconocido"
        : rawEstadoLog;

    // 1. Evaluar precondiciones sobre los pasos previos ya resueltos
    // Se valida por `completado` (evidencia real del paso previo) y no por `estado === "completado"`,
    // para evitar que advertencias recomendadas de pasos anteriores bloqueen en cascada a los siguientes.
    const precondicionesEvaluadas = (paso.dependeDe || []).map((dep) => {
      const previo = estadoPorId.get(dep.pasoId);
      const cumplido = Boolean(previo?.completado);
      return {
        pasoId: dep.pasoId,
        pasoOrden: previo?.orden ?? null,
        pasoTitulo: previo?.titulo ?? dep.pasoId,
        tipo: dep.tipo,
        motivo: dep.motivo,
        cumplido,
      };
    });

    const bloqueos = precondicionesEvaluadas.filter((p) => p.tipo === "obligatoria" && !p.cumplido);
    const alertas = precondicionesEvaluadas
      .filter((p) => p.tipo === "recomendada" && !p.cumplido)
      .map((p) => p.motivo);

    // 2. Evaluar evidencia propia del paso
    let completado = false;
    let resumenEvidencia = "Sin ejecutar";

    switch (paso.id) {
      case "cambio_periodo": {
        if (evidencia.periodoActivoOracle) {
          if (evidencia.coincidePeriodoActivo) {
            completado = true;
            resumenEvidencia = `Período activo en Oracle: ${evidencia.periodoActivoOracle}`;
          } else {
            resumenEvidencia = `Activo en Oracle: ${evidencia.periodoActivoOracle} (seleccionado: ${periodoSel})`;
            alertas.push(
              `El período seleccionado (${periodoSel}) no coincide con el período activo en Oracle (${evidencia.periodoActivoOracle}).`
            );
          }
        } else {
          resumenEvidencia = "No se pudo verificar view/periodo activo";
          alertas.push("No se obtuvo un período activo desde view/periodo?Activo=1.");
        }
        if (evidencia.procesosEnCurso > 0) {
          alertas.push(`Hay ${evidencia.procesosEnCurso} proceso(s) en ejecución en view/logProcesos.`);
        }
        break;
      }

      case "novedades": {
        const { total, abiertas, cerradas } = evidencia.hojas || { total: 0, abiertas: 0, cerradas: 0 };
        if (total === 0) {
          completado = true;
          resumenEvidencia = "Sin hojas pendientes para este período/tipo";
        } else if (abiertas === 0) {
          completado = true;
          resumenEvidencia = `${cerradas} hoja(s) finalizada(s) / autorizada(s)`;
        } else {
          resumenEvidencia = `${abiertas} hoja(s) abierta(s) de ${total} total`;
          alertas.push(
            `Quedan ${abiertas} hoja(s) de novedades sin finalizar/autorizar antes de transformar.`
          );
        }
        break;
      }

      case "transformacion": {
        if (estadoLog === "finalizado") {
          completado = true;
          resumenEvidencia = `Última corrida OK (ID #${ultimoLog.ID})`;
        } else if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `En ejecución en servidor (ID #${ultimoLog.ID})`;
        } else if (estadoLog === "error") {
          resumenEvidencia = `Última corrida con ERROR (ID #${ultimoLog.ID})`;
          alertas.push("La última transformación registró error en view/logProcesos.");
        } else {
          resumenEvidencia = "Sin registro reciente de transformación para el período";
        }
        break;
      }

      case "validacion_pre_liq": {
        const valAg = evidencia.validaciones?.agentes;
        if (!evidencia.validaciones?.ejecutadas || !valAg) {
          resumenEvidencia = "Pendiente de ejecutar control de agentes";
        } else if (valAg.totalErrores === 0 && valAg.totalAdvertencias === 0) {
          completado = true;
          resumenEvidencia = `OK (${valAg.totalReglasValidas}/${valAg.totalReglas} reglas sin observaciones)`;
        } else {
          resumenEvidencia = `${valAg.totalErrores} error(es), ${valAg.totalAdvertencias} advertencia(s) (${valAg.totalInconsistencias} registros)`;
          alertas.push(
            `Control de agentes detectó ${valAg.totalInconsistencias} inconsistencia(s). Revisar antes de liquidar.`
          );
        }
        break;
      }

      case "liquidacion": {
        if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `Liquidación en curso (ID #${ultimoLog.ID})`;
        } else if (evidencia.liquidacion?.existe) {
          completado = true;
          resumenEvidencia = `${evidencia.liquidacion.cantidad} liquidación(es) calculada(s) en view/liq`;
        } else if (estadoLog === "error") {
          resumenEvidencia = `Última liquidación con ERROR (ID #${ultimoLog.ID})`;
          alertas.push("La última corrida de liquidación finalizó con error en view/logProcesos.");
        } else {
          resumenEvidencia = "Aún no existen liquidaciones calculadas para el período/tipo";
        }
        break;
      }

      case "validacion_post_liq": {
        const valLiq = evidencia.validaciones?.liquidaciones;
        const valAc = evidencia.validaciones?.acreditaciones;
        if (!evidencia.validaciones?.ejecutadas || (!valLiq && !valAc)) {
          resumenEvidencia = evidencia.liquidacion?.existe
            ? "Lista para ejecutar auditoría de netos, retenciones y CBUs"
            : "Esperando liquidación calculada";
        } else {
          const errores = (valLiq?.totalErrores || 0) + (valAc?.totalErrores || 0);
          const advs = (valLiq?.totalAdvertencias || 0) + (valAc?.totalAdvertencias || 0);
          const inc = (valLiq?.totalInconsistencias || 0) + (valAc?.totalInconsistencias || 0);
          if (errores === 0 && advs === 0) {
            completado = true;
            resumenEvidencia = "Auditoría OK: 0 netos negativos, retenciones y CBUs válidos";
          } else {
            resumenEvidencia = `${errores} error(es), ${advs} advertencia(s) (${inc} hallazgos)`;
            alertas.push(
              `Auditoría post-liquidación detectó ${errores} regla(s) con error y ${advs} con advertencia (${inc} hallazgos).`
            );
          }
        }
        break;
      }

      case "boletas": {
        if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `Generando boletas (ID #${ultimoLog.ID})`;
        } else if (evidencia.boletas?.existe) {
          completado = true;
          resumenEvidencia = `${evidencia.boletas.cantidad} boleta(s) publicada(s) en view/boletas`;
        } else {
          resumenEvidencia = "Sin boletas publicadas para este período/tipo";
        }
        break;
      }

      case "acreditaciones": {
        if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `Generando acreditaciones (ID #${ultimoLog.ID})`;
        } else if (evidencia.acreditaciones?.existe) {
          completado = true;
          resumenEvidencia = `Generadas (Ley=${evidencia.contexto.ley}: ${evidencia.acreditaciones.resumenCantidad} resumen / ${evidencia.acreditaciones.archivoCantidad} líneas TXT)`;
        } else {
          resumenEvidencia = `Sin archivo de acreditación generado para Ley=${evidencia.contexto.ley}`;
        }
        break;
      }

      case "ddjj_previsional": {
        if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `Procesando DDJJ (ID #${ultimoLog.ID})`;
        } else if (evidencia.ddjj?.existe) {
          completado = true;
          resumenEvidencia = `DDJJ procesada (${evidencia.ddjj.liquidacionesVinculadas} liquidación(es) vinculadas)`;
        } else {
          resumenEvidencia = "Sin DDJJ Previsional generada para el período";
        }
        break;
      }

      case "ipsst": {
        if (estadoLog === "en_ejecucion") {
          resumenEvidencia = `Generando archivo IPSST (ID #${ultimoLog.ID})`;
        } else if (evidencia.ipsst?.existe) {
          completado = true;
          resumenEvidencia = `Disponible (${evidencia.ipsst.resumenCantidad} resumen / ${evidencia.ipsst.archivoCantidad} líneas TXT)`;
        } else {
          resumenEvidencia = "Pendiente de generar archivo IPSST";
        }
        break;
      }

      case "reportes": {
        if (evidencia.liquidacion?.existe) {
          completado = true;
          resumenEvidencia = "Planillas y reportes oficiales listos para consulta y exportación";
        } else {
          resumenEvidencia = "Requiere liquidación calculada";
        }
        break;
      }
    }

    // 3. Resolver estado final del paso
    let estado = "disponible";
    if (bloqueos.length > 0 && !completado) {
      estado = "bloqueado";
    } else if (estadoLog === "en_ejecucion") {
      estado = "en_ejecucion";
    } else if (completado && alertas.length === 0) {
      estado = "completado";
    } else if (completado && alertas.length > 0) {
      estado = "con_advertencias";
    } else if (alertas.length > 0) {
      estado = "con_advertencias";
    } else {
      estado = "disponible";
    }

    const evaluado = {
      ...paso,
      estado,
      completado,
      ultimoLog,
      estadoLog,
      precondicionesEvaluadas,
      bloqueos,
      alertas,
      resumenEvidencia,
    };

    estadoPorId.set(paso.id, evaluado);
    pasosEvaluados.push(evaluado);
  }

  const completados = pasosEvaluados.filter((p) => p.completado).length;
  const total = pasosEvaluados.length;
  const porcentaje = total > 0 ? Math.round((completados / total) * 100) : 0;

  const proximoPaso =
    pasosEvaluados.find((p) => !p.completado && p.estado !== "bloqueado") ||
    pasosEvaluados.find((p) => !p.completado) ||
    null;

  const resumenSalidas = [
    {
      id: "panel",
      titulo: "Control Analítico (Panel)",
      formato: "Grilla / Detalle",
      route: "/panel",
      icono: "mdi-view-dashboard",
      disponible: Boolean(evidencia.liquidacion?.existe),
      detalle: evidencia.liquidacion?.existe
        ? `${evidencia.liquidacion.cantidad} liquidaciones`
        : "Requiere liquidar",
    },
    {
      id: "boletas",
      titulo: "Boletas de Sueldo",
      formato: "PDF Individual / Masivo",
      route: "/boletas",
      icono: "mdi-file-pdf-box",
      disponible: Boolean(evidencia.boletas?.existe),
      detalle: evidencia.boletas?.existe
        ? `${evidencia.boletas.cantidad} boletas`
        : "Ejecutar Paso 7",
    },
    {
      id: "acreditaciones",
      titulo: `Acreditaciones (Ley=${evidencia.contexto?.ley ?? 0})`,
      formato: "Excel Resumen + Detalle + TXT",
      route: "/acredit",
      icono: "mdi-bank-transfer",
      disponible: Boolean(evidencia.acreditaciones?.existe),
      detalle: evidencia.acreditaciones?.existe
        ? `${evidencia.acreditaciones.archivoCantidad} reg. TXT`
        : "Ejecutar Paso 8",
    },
    {
      id: "ddjj",
      titulo: "DDJJ Previsional",
      formato: "TXT + Excel",
      route: "/prevision",
      icono: "mdi-shield-check",
      disponible: Boolean(evidencia.ddjj?.existe),
      detalle: evidencia.ddjj?.existe
        ? `${evidencia.ddjj.liquidacionesVinculadas} liq. vinculadas`
        : "Procesar Paso 9",
    },
    {
      id: "ipsst",
      titulo: "Obra Social IPSST",
      formato: "Excel Resumen + TXT",
      route: "/ipsst",
      icono: "mdi-hospital-box",
      disponible: Boolean(evidencia.ipsst?.existe),
      detalle: evidencia.ipsst?.existe
        ? `${evidencia.ipsst.archivoCantidad} reg. TXT`
        : "Ejecutar Paso 10",
    },
    {
      id: "reportes",
      titulo: "Reportes y Planillas",
      formato: "Excel / Planillas Oficiales",
      route: "/repo",
      icono: "mdi-chart-box-outline",
      disponible: Boolean(evidencia.liquidacion?.existe),
      detalle: evidencia.liquidacion?.existe ? "Habilitado" : "Requiere liquidar",
    },
  ];

  return {
    pasos: pasosEvaluados,
    progreso: { completados, total, porcentaje },
    proximoPaso,
    resumenSalidas,
    periodoActivoOracle: evidencia.periodoActivoOracle || "",
    coincidePeriodoActivo: Boolean(evidencia.coincidePeriodoActivo),
    procesosEnCurso: evidencia.procesosEnCurso || 0,
    procesosEnCursoDetalle: evidencia.procesosEnCursoDetalle || [],
  };
}
