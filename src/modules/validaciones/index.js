import ValidacionesDialog from "./components/ValidacionesDialog.vue";
import ValidacionesBadge from "./components/ValidacionesBadge.vue";
import * as entradas from "./entradas/index.js";
import * as validadorService from "./services/validadorService.js";
import * as validacionExport from "./services/validacionExport.js";
import * as composable from "./composables/useValidaciones.js";

export {
  ValidacionesDialog,
  ValidacionesBadge,
  entradas,
  validadorService,
  validacionExport,
  composable,
};

export * from "./entradas/index.js";
export * from "./services/validadorService.js";
export * from "./services/validacionExport.js";
export * from "./composables/useValidaciones.js";
