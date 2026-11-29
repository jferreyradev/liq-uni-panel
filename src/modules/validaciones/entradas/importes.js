/**
 * Validadores de importes y cantidades numéricas para formularios
 */

export const reglaMontoPositivo = [
  (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return true;
    const num = Number(String(value).replace(",", "."));
    if (isNaN(num)) return "Debe ser un número válido";
    if (num <= 0) return "El importe debe ser mayor a cero";
    return true;
  },
];

export const reglaMontoNoNegativo = [
  (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return true;
    const num = Number(String(value).replace(",", "."));
    if (isNaN(num)) return "Debe ser un número válido";
    if (num < 0) return "El importe no puede ser negativo";
    return true;
  },
];

export const reglaPorcentaje = [
  (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return true;
    const num = Number(String(value).replace(",", "."));
    if (isNaN(num)) return "Debe ser un número válido";
    if (num < 0 || num > 100) return "El porcentaje debe estar entre 0 y 100";
    return true;
  },
];
