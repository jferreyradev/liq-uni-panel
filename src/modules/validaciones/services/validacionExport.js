import { utils, writeFileXLSX } from "xlsx";
import { agregaTitulosExcel } from "@/utils/reportes";

/**
 * Exporta el reporte de inconsistencias a un archivo Excel (.xlsx).
 * @param {Array} resultados - Array de resultados devueltos por validadorService
 * @param {Object} store - Store de filtros
 * @param {string} [codigoRegla] - Si se exporta una regla individual
 * @returns {string} Nombre del archivo generado
 */
export function exportarInconsistenciasExcel(resultados, store, codigoRegla = null) {
  const wb = utils.book_new();
  const periodoCompacto = store.liqCompactString || "Periodo";
  const modoLey = store.leyTag || (Number(store.ley) === 1 ? "Ley" : "Efe");

  // 1. Hoja de Resumen de Reglas
  const filasResumen = (resultados || []).map((r) => [
    r.codigo,
    r.titulo,
    r.ambito,
    r.nivel.toUpperCase(),
    r.ok ? "CORRECTO" : "CON OBSERVACIONES",
    r.totalInconsistencias,
    r.duracionMs ? `${r.duracionMs} ms` : "-",
    r.sugerencia,
  ]);

  const titulosResumen = [
    "Código",
    "Validación",
    "Ámbito",
    "Severidad",
    "Estado",
    "Cant. Observados",
    "Tiempo",
    "Sugerencia de Solución",
  ];
  agregaTitulosExcel(
    filasResumen,
    "Resumen de Validaciones de Liquidación",
    store.liqStringLey || store.liqString || "",
    titulosResumen
  );
  const wsResumen = utils.aoa_to_sheet(filasResumen);
  wsResumen["!cols"] = [
    { wch: 12 },
    { wch: 35 },
    { wch: 18 },
    { wch: 15 },
    { wch: 22 },
    { wch: 18 },
    { wch: 12 },
    { wch: 50 },
  ];
  utils.book_append_sheet(wb, wsResumen, "Resumen Reglas");

  // 2. Hoja de Detalle de Agentes Observados
  const todasInconsistencias = [];
  for (const r of resultados || []) {
    if (codigoRegla && r.codigo !== codigoRegla && r.id !== codigoRegla) continue;
    for (const item of r.inconsistencias || []) {
      todasInconsistencias.push([
        r.codigo,
        r.titulo,
        item.documento || "-",
        `${item.apellido || ""} ${item.nombre || ""}`.trim() || "-",
        item.cuil || "-",
        item.orden || "-",
        item.valorObservado || "-",
        item.motivo || "-",
        item.sugerencia || r.sugerencia || "-",
      ]);
    }
  }

  const titulosDetalle = [
    "Cód. Regla",
    "Nombre Regla",
    "Documento",
    "Agente (Apellido y Nombre)",
    "CUIL",
    "Orden / Cargo",
    "Valor Observado",
    "Motivo de Inconsistencia",
    "Acción Sugerida",
  ];
  agregaTitulosExcel(
    todasInconsistencias,
    "Detalle de Inconsistencias de Liquidación",
    store.liqStringLey || store.liqString || "",
    titulosDetalle
  );
  const wsDetalle = utils.aoa_to_sheet(todasInconsistencias);
  wsDetalle["!cols"] = [
    { wch: 12 },
    { wch: 32 },
    { wch: 14 },
    { wch: 30 },
    { wch: 16 },
    { wch: 14 },
    { wch: 30 },
    { wch: 45 },
    { wch: 45 },
  ];
  utils.book_append_sheet(wb, wsDetalle, "Detalle Observados");

  // Nombre de archivo corto y estandarizado
  const sufijoRegla = codigoRegla ? `_${codigoRegla}` : "";
  const nombreArchivo = `${periodoCompacto}_Inconsistencias${sufijoRegla}_${modoLey}.xlsx`;

  writeFileXLSX(wb, nombreArchivo, { compression: true });
  return nombreArchivo;
}
