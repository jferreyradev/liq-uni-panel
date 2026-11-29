/**
 * Validador de CUIL / CUIT (Argentina)
 * Estructura: 11 dígitos numéricos
 * Algoritmo: Ponderación Módulo 11
 */

export function esCuilValido(cuil, estricto = false) {
  if (cuil === null || cuil === undefined || cuil === "") return true;
  const str = String(cuil).replace(/[-\s]/g, "").trim();
  if (str.length === 0) return true;
  if (!/^\d{11}$/.test(str)) return false;
  if (!estricto) return true;

  const ponderadores = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let suma = 0;
  for (let i = 0; i < 10; i++) {
    suma += Number(str[i]) * ponderadores[i];
  }

  const resto = suma % 11;
  let dvEsperado = 11 - resto;
  if (dvEsperado === 11) dvEsperado = 0;
  else if (dvEsperado === 10) dvEsperado = 9;

  return Number(str[10]) === dvEsperado;
}

export const reglaCuil = [
  (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return true;
    const str = String(value).replace(/[-\s]/g, "").trim();
    if (str.length !== 11) return "El CUIL debe tener exactamente 11 dígitos";
    if (!/^\d{11}$/.test(str)) return "El CUIL debe contener únicamente dígitos numéricos";
    return true;
  },
];
