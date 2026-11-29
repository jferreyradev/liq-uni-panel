/**
 * Validador de CBU (Clave Bancaria Uniforme - Argentina)
 * Estructura: 22 dígitos numéricos
 * Bloque 1 (8 dígitos): Bco (3) + Suc (4) + DV1 (1)
 * Bloque 2 (14 dígitos): Cuenta (13) + DV2 (1)
 */

export function esCbuValido(cbu, estricto = false) {
  if (cbu === null || cbu === undefined || cbu === "") return true; // Vacío no falla; para obligatorio usar required
  const str = String(cbu).trim();
  if (str.length === 0) return true;
  if (!/^\d{22}$/.test(str)) return false;
  if (!estricto) return true;

  // Verificación de Bloque 1
  const ponderador1 = [7, 1, 3, 9, 7, 1, 3];
  let suma1 = 0;
  for (let i = 0; i < 7; i++) {
    suma1 += Number(str[i]) * ponderador1[i];
  }
  const dv1Esperado = (10 - (suma1 % 10)) % 10;
  if (Number(str[7]) !== dv1Esperado) return false;

  // Verificación de Bloque 2
  const ponderador2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3];
  let suma2 = 0;
  for (let i = 0; i < 13; i++) {
    suma2 += Number(str[8 + i]) * ponderador2[i];
  }
  const dv2Esperado = (10 - (suma2 % 10)) % 10;
  if (Number(str[21]) !== dv2Esperado) return false;

  return true;
}

export const reglaCbu = [
  (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return true;
    const str = String(value).trim();
    if (str.length !== 22) return "El CBU debe tener exactamente 22 dígitos";
    if (!/^\d{22}$/.test(str)) return "El CBU debe contener únicamente dígitos numéricos";
    return true;
  },
];
