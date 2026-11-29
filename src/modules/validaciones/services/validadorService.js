import {
  obtenerTodasLasReglas,
  obtenerReglasPorAmbito,
  obtenerReglaPorCodigo,
} from "../rules/index.js";

/**
 * Ejecuta una regla específica contra el contexto provisto.
 * @param {string} codigoOId - Código (ej. 'VAL-001') o id (ej. 'netos-negativos')
 * @param {Object} [contexto={}] - { store, queryStr, ... }
 * @returns {Promise<Object>}
 */
export async function validarRegla(codigoOId, contexto = {}) {
  const regla = obtenerReglaPorCodigo(codigoOId);
  if (!regla) {
    throw new Error(`Regla de validación no encontrada: ${codigoOId}`);
  }

  const inicio = performance.now();
  let ejecucion;
  try {
    ejecucion = await regla.ejecutar(contexto);
  } catch (err) {
    ejecucion = {
      ok: false,
      errorEjecucion: err.message || String(err),
      inconsistencias: [],
    };
  }
  const duracionMs = Math.round(performance.now() - inicio);

  const inconsistencias = ejecucion.inconsistencias || [];
  return {
    codigo: regla.codigo,
    id: regla.id,
    titulo: regla.titulo,
    ambito: regla.ambito,
    nivel: regla.nivel,
    descripcion: regla.descripcion,
    sugerencia: regla.sugerencia,
    rutaSugerida: regla.rutaSugerida,
    ok: ejecucion.ok !== false && inconsistencias.length === 0,
    inconsistencias,
    totalInconsistencias: inconsistencias.length,
    duracionMs,
    errorEjecucion: ejecucion.errorEjecucion || null,
  };
}

/**
 * Ejecuta todas las reglas que correspondan a un ámbito (o todas si no se especifica).
 * @param {string} [ambito] - 'acreditaciones' | 'liquidaciones' | 'agentes' | 'todos'
 * @param {Object} [contexto={}]
 * @returns {Promise<Object>} Resumen consolidado con lista de resultados
 */
export async function validarAmbito(ambito, contexto = {}) {
  const reglas = obtenerReglasPorAmbito(ambito);
  const promesas = reglas.map((r) => validarRegla(r.codigo, contexto));
  const resultados = await Promise.all(promesas);

  let totalErrores = 0;
  let totalAdvertencias = 0;
  let totalInconsistencias = 0;
  let totalReglasValidas = 0;

  for (const res of resultados) {
    if (!res.ok) {
      if (res.nivel === "error") totalErrores++;
      else totalAdvertencias++;
      totalInconsistencias += res.totalInconsistencias;
    } else {
      totalReglasValidas++;
    }
  }

  return {
    ambito: ambito || "todos",
    totalReglas: resultados.length,
    totalReglasValidas,
    totalErrores,
    totalAdvertencias,
    totalInconsistencias,
    resultados,
  };
}

/**
 * Ejecuta la totalidad del catálogo de reglas registradas.
 * @param {Object} [contexto={}]
 * @returns {Promise<Object>}
 */
export async function validarTodo(contexto = {}) {
  return validarAmbito("todos", contexto);
}

/**
 * Devuelve el catálogo de reglas disponibles para consulta o renderizado previo.
 */
export function listarReglas(filtro = {}) {
  let lista = obtenerTodasLasReglas();
  if (filtro.ambito) {
    const a = filtro.ambito.toLowerCase();
    lista = lista.filter((r) => r.ambito.toLowerCase() === a);
  }
  if (filtro.nivel) {
    lista = lista.filter((r) => r.nivel === filtro.nivel);
  }
  return lista;
}
