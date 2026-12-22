/**
 * Utilidades compartidas para detectar, resumir y recordar el estado de bloqueo
 * de cuentas bancarias en el flujo de Acreditaciones (pre y post generación).
 */

const STORAGE_PREFIX = "liq_bloqueos_acred:v1";

const BLOQ_KEYS = [
  "Bloq",
  "BLOQ",
  "BLOQUEADO",
  "Bloqueado",
  "BLOQUEO",
  "Bloqueo",
  "CTABLOQ",
  "CtaBloq",
];

/**
 * Obtiene el valor crudo del campo de bloqueo desde los posibles alias de Oracle.
 * @param {Record<string, any>|null|undefined} item
 * @returns {*}
 */
export function obtenerValorBloqueo(item) {
  if (!item || typeof item !== "object") return undefined;
  for (const key of BLOQ_KEYS) {
    if (item[key] !== undefined) return item[key];
  }
  return undefined;
}

/**
 * Determina de forma robusta si un registro está bloqueado, soportando
 * valores numéricos (0/1), booleanos y textos devueltos por vistas Oracle.
 * @param {Record<string, any>|*} itemOrValue
 * @returns {boolean}
 */
export function esRegistroBloqueado(itemOrValue) {
  const raw =
    itemOrValue && typeof itemOrValue === "object"
      ? obtenerValorBloqueo(itemOrValue)
      : itemOrValue;

  if (raw === null || raw === undefined || raw === "") return false;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return Number.isFinite(raw) && raw !== 0;

  const norm = String(raw)
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (!norm) return false;

  if (
    norm === "0" ||
    norm === "N" ||
    norm === "NO" ||
    norm === "FALSE" ||
    norm === "F" ||
    norm === "ACTIVO" ||
    norm === "ACREDITABLE" ||
    norm === "ACREDITAR" ||
    norm.startsWith("SIN BLOQ") ||
    norm.startsWith("NO BLOQ") ||
    norm.startsWith("DESBLOQ")
  ) {
    return false;
  }

  if (
    norm === "1" ||
    norm === "S" ||
    norm === "SI" ||
    norm === "TRUE" ||
    norm === "T" ||
    norm === "Y" ||
    norm === "YES" ||
    norm.includes("BLOQ") ||
    norm.includes("NO ACRED") ||
    norm.includes("RETEN") ||
    norm.includes("EXCLU")
  ) {
    return true;
  }

  if (/^-?\d+(\.\d+)?$/.test(norm)) {
    return Number(norm) !== 0;
  }

  return false;
}

/**
 * Etiqueta legible para tablas y exportaciones Excel.
 * @param {Record<string, any>|*} itemOrValue
 * @returns {"BLOQUEADO"|"ACTIVO"}
 */
export function etiquetaEstadoBloqueo(itemOrValue) {
  return esRegistroBloqueado(itemOrValue) ? "BLOQUEADO" : "ACTIVO";
}

/**
 * Extrae el número de repartición de un registro de liquidación/acreditación.
 * @param {Record<string, any>|null|undefined} item
 * @returns {number}
 */
export function obtenerReparticionItem(item) {
  if (!item || typeof item !== "object") return 0;
  const raw = item.REPARTICIONID ?? item.ReparticionId ?? item.IDREP ?? item.IdRep ?? 0;
  return Number(raw) || 0;
}

/**
 * Extrae el número de orden/boleta de un registro.
 * @param {Record<string, any>|null|undefined} item
 * @returns {number}
 */
export function obtenerOrdenItem(item) {
  if (!item || typeof item !== "object") return 0;
  const raw = item.ORDEN ?? item.Orden ?? 0;
  return Number(raw) || 0;
}

/**
 * Clave compuesta estable por repartición y orden para cruzar bloqueos
 * sin colisiones entre reparticiones del mismo municipio (ej. 400 y 401).
 * @param {Record<string, any>|null|undefined} item
 * @param {number} [fallbackRep=0]
 * @returns {string}
 */
export function obtenerClaveCargoRep(item, fallbackRep = 0) {
  const rep = obtenerReparticionItem(item) || Number(fallbackRep) || 0;
  const orden = obtenerOrdenItem(item);
  return `${rep}-${orden}`;
}

/**
 * Clave única para selección en grillas de detalle de acreditación.
 * @param {Record<string, any>|null|undefined} item
 * @returns {string}
 */
export function obtenerClaveAcreditacion(item) {
  if (!item || typeof item !== "object") return "";
  const rep = obtenerReparticionItem(item);
  const orden = obtenerOrdenItem(item);
  const liqId = item.LIQUIDACIONID ?? item.LiquidacionId ?? item.ID ?? "";
  return `${rep}-${orden}-${liqId}`;
}

/**
 * Calcula totales de cantidad e importe neto diferenciando activos y bloqueados.
 * @param {Array<Record<string, any>>} items
 * @returns {{ total: number, activos: number, bloqueados: number, netoTotal: number, netoActivos: number, netoBloqueados: number }}
 */
export function resumirAcreditaciones(items = []) {
  const lista = Array.isArray(items) ? items : [];
  let activos = 0;
  let bloqueados = 0;
  let netoActivos = 0;
  let netoBloqueados = 0;

  for (const item of lista) {
    const neto = Number(item?.Neto ?? item?.NETO ?? item?.IMPORTE ?? 0) || 0;
    if (esRegistroBloqueado(item)) {
      bloqueados++;
      netoBloqueados += neto;
    } else {
      activos++;
      netoActivos += neto;
    }
  }

  return {
    total: lista.length,
    activos,
    bloqueados,
    netoTotal: netoActivos + netoBloqueados,
    netoActivos,
    netoBloqueados,
  };
}

/**
 * Construye la clave de almacenamiento local para los bloqueos de un contexto de liquidación.
 * @param {{ periodoDMY?: string, tipoliq?: number|string, nroadi?: number|string }} ctx
 * @returns {string}
 */
export function claveContextoBloqueos(ctx = {}) {
  const periodo = String(ctx.periodoDMY || "").trim() || "sin-periodo";
  const tipo = Number(ctx.tipoliq) || 1;
  const adi = Number(ctx.nroadi) || 0;
  return `${STORAGE_PREFIX}:${periodo}:${tipo}:${adi}`;
}

const memoryStorage = new Map();

function getStorageSafe() {
  try {
    const candidate =
      (typeof window !== "undefined" && window.localStorage) ||
      (typeof globalThis !== "undefined" && globalThis.localStorage) ||
      null;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function"
    ) {
      return candidate;
    }
  } catch {
    // ignore storage access errors
  }
  return {
    getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
    setItem: (key, val) => {
      memoryStorage.set(key, String(val));
    },
    removeItem: (key) => {
      memoryStorage.delete(key);
    },
  };
}

/**
 * Lee el mapa de bloqueos registrados localmente para el período/tipo/adicional activo.
 * @param {{ periodoDMY?: string, tipoliq?: number|string, nroadi?: number|string }} ctx
 * @returns {Record<string, { key: string, rep: number, orden: number, documento: string, apellido: string, nombre: string, efectivo: boolean, ley: boolean, updatedAt: string }>}
 */
export function leerBloqueosLocales(ctx = {}) {
  const storage = getStorageSafe();
  if (!storage) return {};
  try {
    const raw = storage.getItem(claveContextoBloqueos(ctx));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function guardarBloqueosLocales(ctx, mapa) {
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    const key = claveContextoBloqueos(ctx);
    if (!mapa || Object.keys(mapa).length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(mapa));
    }
  } catch {
    // ignore quota/privacy errors
  }
}

/**
 * Registra un bloqueo confirmado en el mapa local para el contexto indicado.
 * @param {{ periodoDMY?: string, tipoliq?: number|string, nroadi?: number|string }} ctx
 * @param {Record<string, any>} item
 * @param {number} esLey 0 (Efectivo) o 1 (Ley Especial)
 * @param {number} [fallbackRep=0]
 * @returns {Record<string, any>} mapa actualizado
 */
export function registrarBloqueoLocal(ctx, item, esLey, fallbackRep = 0) {
  const mapa = { ...leerBloqueosLocales(ctx) };
  const rep = obtenerReparticionItem(item) || Number(fallbackRep) || 0;
  const orden = obtenerOrdenItem(item);
  if (!orden) return mapa;

  const key = `${rep}-${orden}`;
  const prev = mapa[key] || {
    key,
    rep,
    orden,
    documento: "",
    apellido: "",
    nombre: "",
    efectivo: false,
    ley: false,
  };

  mapa[key] = {
    ...prev,
    rep,
    orden,
    documento: String(item.DOCUMENTO ?? item.Documento ?? item.CUIL ?? prev.documento ?? ""),
    apellido: String(item.APELLIDO ?? item.Apellido ?? prev.apellido ?? ""),
    nombre: String(item.NOMBRE ?? item.Nombre ?? prev.nombre ?? ""),
    efectivo: prev.efectivo || Number(esLey) === 0,
    ley: prev.ley || Number(esLey) === 1,
    updatedAt: new Date().toISOString(),
  };

  guardarBloqueosLocales(ctx, mapa);
  return mapa;
}

/**
 * Quita una modalidad de bloqueo del mapa local (cuando se desbloquea desde Acreditaciones).
 * @param {{ periodoDMY?: string, tipoliq?: number|string, nroadi?: number|string }} ctx
 * @param {Record<string, any>} item
 * @param {number} esLey 0 (Efectivo) o 1 (Ley Especial)
 * @param {number} [fallbackRep=0]
 * @returns {Record<string, any>} mapa actualizado
 */
export function eliminarBloqueoLocal(ctx, item, esLey, fallbackRep = 0) {
  const mapa = { ...leerBloqueosLocales(ctx) };
  const rep = obtenerReparticionItem(item) || Number(fallbackRep) || 0;
  const orden = obtenerOrdenItem(item);
  if (!orden) return mapa;

  const key = `${rep}-${orden}`;
  const prev = mapa[key];
  if (!prev) return mapa;

  const nextEfectivo = Number(esLey) === 0 ? false : Boolean(prev.efectivo);
  const nextLey = Number(esLey) === 1 ? false : Boolean(prev.ley);

  if (!nextEfectivo && !nextLey) {
    delete mapa[key];
  } else {
    mapa[key] = {
      ...prev,
      efectivo: nextEfectivo,
      ley: nextLey,
      updatedAt: new Date().toISOString(),
    };
  }

  guardarBloqueosLocales(ctx, mapa);
  return mapa;
}

/**
 * Limpia todas las marcas locales de bloqueo para el contexto indicado.
 * @param {{ periodoDMY?: string, tipoliq?: number|string, nroadi?: number|string }} ctx
 * @returns {Record<string, any>}
 */
export function limpiarBloqueosLocales(ctx = {}) {
  guardarBloqueosLocales(ctx, {});
  return {};
}

/**
 * Devuelve una etiqueta descriptiva de la modalidad bloqueada de un cargo.
 * @param {{ efectivo?: boolean, ley?: boolean }|null|undefined} estado
 * @returns {string}
 */
export function describirModalidadBloqueo(estado) {
  if (!estado) return "";
  if (estado.efectivo && estado.ley) return "Ambos (Efectivo y Ley)";
  if (estado.efectivo) return "Efectivo (0)";
  if (estado.ley) return "Ley Especial (1)";
  return "";
}
