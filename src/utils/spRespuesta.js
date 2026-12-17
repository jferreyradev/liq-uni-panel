/**
 * Normalización de la respuesta de los Stored Procedures.
 *
 * El backend devuelve el resultado con distintas envolturas ("out", "datos.out",
 * "vError", "valorError", ...) y antes cada componente repetía su propia cadena
 * de fallback. Esta centraliza la interpretación para que el cambio de contrato
 * se resuelva en un único lugar y pueda testearse de forma aislada.
 */

export const SP_OK = 0;
export const SP_ERROR = -1;

/**
 * Determina si un texto devuelto en ValorError/vError corresponde en realidad
 * a un mensaje de confirmación exitosa de Oracle (ej: MOD_FUNCIONES.BLOQUEAR_CTA_BCO
 * devuelve ValorSalida="0" y ValorError="Operación realizada con éxito.").
 *
 * @param {*} value
 * @returns {boolean}
 */
export function isSpSuccessMessage(value) {
  if (typeof value !== 'string') return false;
  const norm = value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return false;
  return (
    norm === 'ok' ||
    norm === 'exito' ||
    norm.includes('con exito') ||
    norm.includes('exitosamente') ||
    norm.includes('exitoso') ||
    norm.includes('realizada correctamente') ||
    norm.includes('realizado correctamente') ||
    norm.includes('se bloqueo') ||
    norm.includes('se desbloqueo')
  );
}

/**
 * Extrae el par (ValorSalida numérico, ValorError texto) cuando un SP de Oracle
 * (como MOD_FUNCIONES.BLOQUEAR_CTA_BCO / DESBLOQUEAR_CTA_BCO) usa ValorSalida
 * como código de estado y ValorError como mensaje descriptivo.
 *
 * @param {Object} container
 * @returns {{ matched: boolean, ok: boolean, code: number, message: string, out: Object } | null}
 */
export function parseValorSalidaTextoContract(container) {
  if (!container || typeof container !== 'object') return null;

  const outObj =
    container.out && typeof container.out === 'object'
      ? container.out
      : container.datos?.out && typeof container.datos.out === 'object'
        ? container.datos.out
        : container;

  if (!outObj || typeof outObj !== 'object') return null;

  const rawSalida =
    outObj.ValorSalida ??
    outObj.valorSalida ??
    outObj.VALORSALIDA;

  const rawErr =
    outObj.ValorError ??
    outObj.valorError ??
    outObj.VALORERROR;

  if (rawSalida === undefined || rawSalida === null || rawSalida === '') return null;
  if (typeof rawErr !== 'string' || !rawErr.trim()) return null;

  const salidaTrim = String(rawSalida).trim();
  if (!/^-?\d+$/.test(salidaTrim)) return null;

  const errTrim = rawErr.trim();
  // Si ValorError es numérico, no aplica este contrato de mensaje en texto
  if (/^-?\d+$/.test(errTrim)) return null;

  const salidaNum = Number(salidaTrim);
  if (salidaNum === 0 && isSpSuccessMessage(errTrim)) {
    return {
      matched: true,
      ok: true,
      code: SP_OK,
      message: errTrim,
      out: outObj,
    };
  }

  return {
    matched: true,
    ok: false,
    code: salidaNum !== 0 ? salidaNum : SP_ERROR,
    message: errTrim,
    out: outObj,
  };
}

/**
 * Convierte un valor arbitrario en un código de error numérico.
 *
 * @param {*} value
 * @returns {number|undefined} undefined si no hay dato; -1 si el dato no es numérico
 */
export function toErrorCode(value) {
  if (value === undefined || value === null || value === '') return undefined;

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : SP_ERROR;
  }

  const str = String(value).trim();
  if (!/^-?\d+$/.test(str)) return SP_ERROR;

  const num = Number(str);
  return Number.isFinite(num) ? num : SP_ERROR;
}

/**
 * Resuelve el código de error de una respuesta de SP.
 *
 * - 0  => operación exitosa
 * - N  => error de negocio con código N
 * - -1 => error genérico (red, HTTP o mensaje sin código)
 *
 * @param {Object} result resultado de ejecutarSP
 * @returns {number}
 */
export function resolveSpErrorCode(result = {}) {
  const { operacionOk, valorError, out, datos } = result || {};

  const contratoSalidaTexto = parseValorSalidaTextoContract(result);
  if (contratoSalidaTexto?.matched) {
    return contratoSalidaTexto.code;
  }

  const primary = toErrorCode(valorError);
  if (primary !== undefined && primary !== SP_ERROR) return primary;

  const candidates = [
    out?.vError,
    out?.VERROR,
    out?.ValorError,
    out?.valorError,
    out?.VALORERROR,
    datos?.out?.vError,
    datos?.out?.VERROR,
    datos?.out?.ValorError,
    datos?.out?.valorError,
    datos?.out?.VALORERROR,
    datos?.vError,
    datos?.VERROR,
    datos?.ValorError,
  ];

  for (const candidate of candidates) {
    const code = toErrorCode(candidate);
    if (code !== undefined) return code;
  }

  if (primary === SP_ERROR) return SP_ERROR;

  return operacionOk ? SP_OK : SP_ERROR;
}

/**
 * Extrae el mensaje de error de la respuesta del SP.
 *
 * @param {Object} result resultado de ejecutarSP
 * @param {string} [fallback]
 * @returns {string}
 */
export function extractSpMessage(result = {}, fallback = 'No se pudo completar la operación') {
  const { errorMsg, errmsg, out, datos } = result || {};

  const contratoSalidaTexto = parseValorSalidaTextoContract(result);
  if (contratoSalidaTexto?.matched && contratoSalidaTexto.message) {
    return contratoSalidaTexto.message;
  }

  const candidates = [
    errorMsg,
    out?.vErrorMsg,
    out?.VERRORMSG,
    out?.vErrorMsj,
    out?.VERRORMSJ,
    out?.vMensaje,
    out?.VMENSAJE,
    out?.errorMsg,
    out?.ErrorMsg,
    out?.mensaje,
    out?.MENSAJE,
    out?.message,
    out?.MESSAGE,
    out?.error,
    datos?.out?.vErrorMsg,
    datos?.out?.VERRORMSG,
    datos?.out?.vErrorMsj,
    datos?.out?.VERRORMSJ,
    datos?.out?.vMensaje,
    datos?.out?.VMENSAJE,
    datos?.out?.errorMsg,
    datos?.out?.mensaje,
    datos?.out?.MENSAJE,
    datos?.out?.message,
    datos?.out?.error,
    errmsg,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const trimmed = candidate.trim();
      // "0" o "ok" no son mensajes de error para el usuario
      if (trimmed !== '0' && trimmed.toLowerCase() !== 'ok') {
        return trimmed;
      }
    }
  }

  return fallback;
}

/**
 * Indica si la operación fue exitosa (HTTP ok y código de error 0).
 *
 * @param {Object} result resultado de ejecutarSP
 * @returns {boolean}
 */
export function isSpOk(result = {}) {
  if (!result) return false;
  const contratoSalidaTexto = parseValorSalidaTextoContract(result);
  if (contratoSalidaTexto?.matched) {
    return contratoSalidaTexto.ok;
  }
  if (!result.operacionOk) return false;
  return resolveSpErrorCode(result) === SP_OK;
}
