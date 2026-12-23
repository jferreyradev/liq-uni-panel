/**
 * Definición declarativa y ordenada del Proceso General de Liquidación.
 *
 * Centraliza los 11 pasos del ciclo completo —desde el Cambio/Apertura de Período
 * hasta la obtención de todas las salidas finales (PDF, Excel y TXT)— junto con
 * sus dependencias (obligatorias y recomendadas), SPs asociados y rutas de acceso.
 */

export const FASES_PROCESO = [
  { id: "apertura", titulo: "Fase 1 · Apertura de Período", color: "indigo", icono: "mdi-calendar-sync" },
  { id: "preparacion", titulo: "Fase 2 · Preparación y Novedades", color: "blue-darken-1", icono: "mdi-notebook-edit-outline" },
  { id: "procesamiento", titulo: "Fase 3 · Cálculo y Control de Liquidación", color: "primary", icono: "mdi-calculator-variant-outline" },
  { id: "distribucion", titulo: "Fase 4 · Boletas y Acreditaciones Bancarias", color: "teal-darken-1", icono: "mdi-bank-transfer" },
  { id: "organismos", titulo: "Fase 5 · Organismos (DDJJ Previsional e IPSST)", color: "deep-purple-darken-1", icono: "mdi-shield-check" },
  { id: "salidas", titulo: "Fase 6 · Planillas y Reportes Oficiales", color: "cyan-darken-3", icono: "mdi-chart-box-outline" },
];

export const PASOS_PROCESO_LIQ = [
  {
    orden: 1,
    id: "cambio_periodo",
    fase: "apertura",
    titulo: "Cambio / Apertura de Período",
    descripcion:
      "Verifica el período activo en Oracle (view/periodo?Activo=1) y permite avanzar al nuevo período mensual cerrando el ciclo anterior.",
    icono: "mdi-calendar-sync",
    sp: "sp/cambioPeriodo",
    patronLog: ["CAMBIO", "PERIODO"],
    dependeDe: [],
    validacionesAmbito: null,
    accion: { label: "Ir a Cambio de Período", tab: "periodo" },
    salidas: [],
  },
  {
    orden: 2,
    id: "novedades",
    fase: "preparacion",
    titulo: "Carga y Cierre de Hojas de Novedades",
    descripcion:
      "Registrar novedades (altas, haberes, varias o archivo TMP_CADENA), ajustar agentes/conceptos y pasar las hojas a estado FINALIZADA o AUTORIZADA.",
    icono: "mdi-notebook-edit-outline",
    sp: "sp/HojaUpdEstado",
    patronLog: null,
    dependeDe: [
      {
        pasoId: "cambio_periodo",
        tipo: "recomendada",
        motivo: "El período seleccionado debería coincidir con el período activo en Oracle para cargar novedades.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Abrir Novedades y Hojas", route: "/hojas" },
    salidas: [
      { label: "Novedades y Hojas", route: "/hojas", icono: "mdi-notebook-edit-outline" },
      { label: "Agentes y Legajos", route: "/agentes", icono: "mdi-account-group" },
      { label: "Cargos y Conceptos", route: "/conceptos", icono: "mdi-format-list-checks" },
    ],
  },
  {
    orden: 3,
    id: "transformacion",
    fase: "preparacion",
    titulo: "Transformación de Novedades",
    descripcion:
      "Ejecuta MOD_TRANS_NOV.PRINCIPAL para transformar las hojas de novedades cerradas en conceptos listos para liquidar.",
    icono: "mdi-swap-horizontal-bold",
    sp: "sp/transform",
    patronLog: ["TRANSFORM", "TRANS_NOV"],
    dependeDe: [
      {
        pasoId: "novedades",
        tipo: "recomendada",
        motivo: "Se recomienda finalizar o autorizar todas las hojas abiertas del período antes de transformar.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Ejecutar Transformación", tab: "transformacion" },
    salidas: [],
  },
  {
    orden: 4,
    id: "validacion_pre_liq",
    fase: "preparacion",
    titulo: "Control Pre-Liquidación (Agentes)",
    descripcion:
      "Ejecuta las reglas de validación previas sobre agentes/legajos (CUIL válidos y consistencia de padrón).",
    icono: "mdi-account-check-outline",
    sp: null,
    patronLog: null,
    dependeDe: [],
    validacionesAmbito: "agentes",
    accion: { label: "Abrir Validaciones", route: "/validaciones" },
    salidas: [
      { label: "Centro de Validaciones", route: "/validaciones", icono: "mdi-shield-search" },
    ],
  },
  {
    orden: 5,
    id: "liquidacion",
    fase: "procesamiento",
    titulo: "Cálculo de Liquidación",
    descripcion:
      "Ejecuta el cálculo masivo (todo el municipio o por repartición), por persona o por cargo.",
    icono: "mdi-calculator-variant-outline",
    sp: "sp/liq",
    patronLog: ["LIQ", "LIQUID"],
    dependeDe: [
      {
        pasoId: "transformacion",
        tipo: "recomendada",
        motivo: "Se recomienda haber ejecutado la transformación si se cargaron novedades en este período.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Ejecutar Liquidación", tab: "liquidacion" },
    salidas: [
      { label: "Panel Principal (Control)", route: "/panel", icono: "mdi-view-dashboard" },
    ],
  },
  {
    orden: 6,
    id: "validacion_post_liq",
    fase: "procesamiento",
    titulo: "Auditoría y Revisión Post-Liquidación",
    descripcion:
      "Controla netos negativos, retenciones excesivas y CBUs inválidos sobre la liquidación calculada antes de emitir boletas o pagar.",
    icono: "mdi-shield-search",
    sp: null,
    patronLog: null,
    dependeDe: [
      {
        pasoId: "liquidacion",
        tipo: "obligatoria",
        motivo: "Debe existir una liquidación calculada en view/liq para poder auditarla.",
      },
    ],
    validacionesAmbito: "post_liq",
    accion: { label: "Revisar en Panel", route: "/panel" },
    salidas: [
      { label: "Panel Principal", route: "/panel", icono: "mdi-view-dashboard" },
      { label: "Validaciones", route: "/validaciones", icono: "mdi-shield-search" },
      { label: "Ajustar Conceptos", route: "/conceptos", icono: "mdi-format-list-checks" },
    ],
  },
  {
    orden: 7,
    id: "boletas",
    fase: "distribucion",
    titulo: "Publicación de Boletas de Sueldo",
    descripcion:
      "Consolida los totales liquidados y genera las boletas digitales disponibles para descarga individual o masiva en PDF.",
    icono: "mdi-file-document-check-outline",
    sp: "sp/generaResumenLiq",
    patronLog: ["RESUMENLIQ", "GENERARESUMEN", "BOLETA"],
    dependeDe: [
      {
        pasoId: "liquidacion",
        tipo: "obligatoria",
        motivo: "Debe existir una liquidación calculada antes de publicar boletas.",
      },
      {
        pasoId: "validacion_post_liq",
        tipo: "recomendada",
        motivo: "Se recomienda resolver netos negativos o inconsistencias antes de publicar boletas.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Publicar Boletas", tab: "boletas" },
    salidas: [
      { label: "Visor y Descarga PDF", route: "/boletas", icono: "mdi-file-pdf-box" },
    ],
  },
  {
    orden: 8,
    id: "acreditaciones",
    fase: "distribucion",
    titulo: "Bloqueos y Acreditaciones Bancarias",
    descripcion:
      "Valida cuentas bancarias (CBU) y netos negativos, aplica bloqueos preventivos si corresponde y genera el archivo bancario de acreditación (modalidad Ley = 0 o Ley = 1).",
    icono: "mdi-bank-transfer",
    sp: "sp/generaArchivoAcred",
    patronLog: ["ACRED", "GENERA_ARCHIVO_ACRED"],
    dependeDe: [
      {
        pasoId: "liquidacion",
        tipo: "obligatoria",
        motivo: "Debe existir una liquidación calculada antes de generar acreditaciones bancarias.",
      },
      {
        pasoId: "validacion_post_liq",
        tipo: "recomendada",
        motivo: "Requiere cuentas bancarias (CBU) validadas (obligatorio) y control/consentimiento ante cargos con NETO < 0.",
      },
    ],
    validacionesAmbito: "acreditaciones",
    accion: { label: "Generar Acreditaciones", tab: "acreditaciones" },
    salidas: [
      { label: "Excel Resumen, Detalle y TXT Banco", route: "/acredit", icono: "mdi-bank-transfer-out" },
    ],
  },
  {
    orden: 9,
    id: "ddjj_previsional",
    fase: "organismos",
    titulo: "Declaración Jurada Previsional (DDJJ)",
    descripcion:
      "Verifica parámetros vigentes, vincula liquidaciones al período DDJJ y ejecuta el cálculo del resumen y DDJJ previsional.",
    icono: "mdi-shield-check",
    sp: "sp/djPrevCargaDDJJ",
    patronLog: ["DJPREV", "DDJJ"],
    dependeDe: [
      {
        pasoId: "liquidacion",
        tipo: "obligatoria",
        motivo: "Debe existir al menos una liquidación del período para vincular a la DDJJ Previsional.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Ir a Previsional (DDJJ)", route: "/prevision" },
    salidas: [
      { label: "TXT y Excel DDJJ Previsional", route: "/prevision", icono: "mdi-file-export-outline" },
    ],
  },
  {
    orden: 10,
    id: "ipsst",
    fase: "organismos",
    titulo: "Archivo IPSST (Obra Social)",
    descripcion:
      "Genera la planilla de retenciones y el archivo TXT mensual de Obra Social IPSST a partir de la DDJJ Previsional.",
    icono: "mdi-hospital-box",
    sp: "sp/archivoIPSSTddjj",
    patronLog: ["IPSST"],
    dependeDe: [
      {
        pasoId: "ddjj_previsional",
        tipo: "obligatoria",
        motivo: "Es obligatorio procesar primero la Declaración Jurada Previsional (Paso 9) para el período.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Generar Archivo IPSST", tab: "ipsst" },
    salidas: [
      { label: "Planilla Excel y TXT IPSST", route: "/ipsst", icono: "mdi-hospital-box-outline" },
    ],
  },
  {
    orden: 11,
    id: "reportes",
    fase: "salidas",
    titulo: "Planillas y Reportes Oficiales",
    descripcion:
      "Emisión del paquete final de planillas oficiales del período (Detalle de Liquidación, Resumen Sueldos, Retenciones, Aportes, Planilla de Ley, etc.).",
    icono: "mdi-chart-box-outline",
    sp: null,
    patronLog: null,
    dependeDe: [
      {
        pasoId: "liquidacion",
        tipo: "obligatoria",
        motivo: "Debe existir una liquidación calculada para emitir las planillas oficiales.",
      },
    ],
    validacionesAmbito: null,
    accion: { label: "Abrir Reportes y Planillas", route: "/repo" },
    salidas: [
      { label: "Reportes y Planillas", route: "/repo", icono: "mdi-file-excel-outline" },
    ],
  },
];

export function obtenerPasoPorId(id) {
  return PASOS_PROCESO_LIQ.find((p) => p.id === id) || null;
}
