import { reglaNetosNegativos } from "./reglaNetosNegativos.js";
import { reglaCbusAcreditacion } from "./reglaCbusAcreditacion.js";
import { reglaCuilAgentes } from "./reglaCuilAgentes.js";
import { reglaRetencionesExcesivas } from "./reglaRetencionesExcesivas.js";

/**
 * Catálogo central de reglas de validación registradas en el sistema.
 * Para agregar una nueva validación, simplemente cree el archivo reglaX.js y súmelo a esta lista.
 */
export const CATALOGO_REGLAS = [
  reglaNetosNegativos,
  reglaCbusAcreditacion,
  reglaCuilAgentes,
  reglaRetencionesExcesivas,
];

export function obtenerTodasLasReglas() {
  return [...CATALOGO_REGLAS];
}

export function obtenerReglasPorAmbito(ambito) {
  if (!ambito || ambito === "todos") return obtenerTodasLasReglas();
  const a = String(ambito).toLowerCase().trim();
  return CATALOGO_REGLAS.filter((r) => r.ambito.toLowerCase() === a);
}

export function obtenerReglaPorCodigo(codigoOId) {
  const clave = String(codigoOId).toLowerCase().trim();
  return (
    CATALOGO_REGLAS.find(
      (r) =>
        r.codigo.toLowerCase() === clave ||
        r.id.toLowerCase() === clave
    ) || null
  );
}
