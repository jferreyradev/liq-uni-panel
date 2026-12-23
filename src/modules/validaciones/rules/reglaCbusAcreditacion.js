import { leerDatos } from "@/shared/services/apiService";
import { esCbuValido } from "../entradas/cbu.js";
import {
  esRegistroBloqueado,
  obtenerClaveCargoRep,
  obtenerReparticionItem,
  obtenerOrdenItem,
} from "@/modules/acreditaciones/utils/estadoBloqueo";

function normalizarDoc(valor) {
  return String(valor ?? "").replace(/\D/g, "").trim();
}

function extraerNeto(row) {
  if (!row || typeof row !== "object") return null;
  const raw = row.Neto ?? row.NETO ?? row.neto;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function extraerCbu(row) {
  if (!row || typeof row !== "object") return "";
  const raw = row.CBU ?? row.cbu ?? row.PERSONACBU ?? row.PersonaCbu;
  if (raw === null || raw === undefined) return "";
  return String(raw).trim();
}

function tieneCampoCbu(rows = []) {
  return Array.isArray(rows) && rows.some(
    (r) =>
      r &&
      typeof r === "object" &&
      ("CBU" in r || "cbu" in r || "PERSONACBU" in r || "PersonaCbu" in r)
  );
}

function construirMapaPersonas(personas = []) {
  const porId = new Map();
  const porDoc = new Map();
  for (const p of personas) {
    if (!p || typeof p !== "object") continue;
    const id = Number(p.ID ?? p.Id ?? p.PERSONAID ?? p.PersonaId ?? 0);
    const doc = normalizarDoc(p.DOCUMENTO ?? p.Documento ?? p.DNI);
    if (id > 0 && !porId.has(id)) porId.set(id, p);
    if (doc && !porDoc.has(doc)) porDoc.set(doc, p);
  }
  return { porId, porDoc };
}

function construirMapaResumen(rows = []) {
  const porRepOrden = new Map();
  const porOrden = new Map();
  const porDoc = new Map();
  for (const r of rows) {
    const rep = obtenerReparticionItem(r);
    const orden = obtenerOrdenItem(r);
    const doc = normalizarDoc(r.DOCUMENTO ?? r.PERSONADOCUMENTO ?? r.Documento);
    if (rep && orden) porRepOrden.set(`${rep}-${orden}`, r);
    if (orden && !porOrden.has(orden)) porOrden.set(orden, r);
    if (doc && !porDoc.has(doc)) porDoc.set(doc, r);
  }
  return { porRepOrden, porOrden, porDoc };
}

function motivoInvalidezCbu(cbu) {
  if (cbu.length === 0) {
    return "CBU vacío (el banco rechazará la acreditación)";
  }
  if (cbu.length !== 22) {
    return `Longitud inválida: ${cbu.length} dígitos (debe tener exactamente 22)`;
  }
  if (!/^\d{22}$/.test(cbu)) {
    return "El CBU debe contener únicamente 22 dígitos numéricos";
  }
  if (!esCbuValido(cbu, true)) {
    return "Dígito verificador de CBU bancario inválido (Módulo 10)";
  }
  return null;
}

function construirSetClavesBloqueadas(clavesBloqueadas) {
  if (!clavesBloqueadas) return new Set();
  if (clavesBloqueadas instanceof Set) return clavesBloqueadas;
  if (Array.isArray(clavesBloqueadas)) return new Set(clavesBloqueadas);
  return new Set();
}

function evaluarFilasCbu(filas = [], { clavesBloqueadas = new Set(), fallbackRep = 0 } = {}) {
  const inconsistencias = [];
  let totalEvaluados = 0;
  let totalBloqueadosOmitidos = 0;
  const vistos = new Set();

  for (const x of filas) {
    const orden = obtenerOrdenItem(x);
    const claveCargo = orden > 0 ? obtenerClaveCargoRep(x, fallbackRep) : "";
    if (esRegistroBloqueado(x) || (claveCargo && clavesBloqueadas.has(claveCargo))) {
      totalBloqueadosOmitidos++;
      continue;
    }

    const neto = extraerNeto(x);
    // Solo se valida cuenta si cobra neto positivo (si NETO no vino informado, se valida por seguridad)
    if (neto !== null && neto <= 0) {
      continue;
    }

    const claveUnica =
      claveCargo ||
      `${x.LIQUIDACIONID ?? ""}-${normalizarDoc(x.DOCUMENTO ?? x.CUIL ?? x.cuil)}`;
    if (vistos.has(claveUnica)) continue;
    vistos.add(claveUnica);

    totalEvaluados++;

    const cbu = extraerCbu(x);
    const motivo = motivoInvalidezCbu(cbu);
    if (!motivo) continue;

    inconsistencias.push({
      codigo: "VAL-002",
      reparticionId: obtenerReparticionItem(x) || null,
      documento: x.DOCUMENTO ?? x.Documento ?? x.CUIL ?? x.cuil,
      apellido: x.Apellido ?? x.APELLIDO ?? "",
      nombre: x.Nombre ?? x.NOMBRE ?? "",
      orden: obtenerOrdenItem(x) || x.Orden || x.ORDEN,
      cuil: x.CUIL ?? x.PERSONACUIL ?? x.cuil ?? "",
      neto: neto ?? 0,
      valorObservado: cbu ? `CBU: ${cbu}` : "(Vacío)",
      motivo,
      sugerencia: "Cargar o corregir el CBU bancario de 22 dígitos en el legajo del agente",
      rutaSugerida: "/agentes",
    });
  }

  return {
    ok: inconsistencias.length === 0,
    inconsistencias,
    totalEvaluados,
    totalBloqueadosOmitidos,
  };
}

async function resolverPersonasConCbu(contexto = {}, opts = {}) {
  if (Array.isArray(contexto.personas)) {
    return {
      personas: contexto.personas,
      disponible: tieneCampoCbu(contexto.personas),
      fuente: "contexto.personas",
    };
  }

  const resPersona = await leerDatos("persona", opts);
  if (resPersona?.operacionOk && Array.isArray(resPersona.datos) && tieneCampoCbu(resPersona.datos)) {
    return {
      personas: resPersona.datos,
      disponible: true,
      fuente: "persona",
    };
  }

  const resLista = await leerDatos("view/personaLista", opts);
  if (resLista?.operacionOk && Array.isArray(resLista.datos) && tieneCampoCbu(resLista.datos)) {
    return {
      personas: resLista.datos,
      disponible: true,
      fuente: "view/personaLista",
    };
  }

  return { personas: [], disponible: false, fuente: null };
}

async function evaluarPreAcreditacion(contexto = {}) {
  const queryLiq = contexto.store?.filterString || contexto.queryStr || "";
  const queryLey = contexto.store?.filterStringLey || contexto.queryStrLey || queryLiq;
  const opts = contexto.signal ? { signal: contexto.signal } : {};
  const fallbackRep = Number(contexto.store?.serverIdRep) || 400;
  const clavesBloqueadas = construirSetClavesBloqueadas(contexto.clavesBloqueadas);

  let liquidaciones = Array.isArray(contexto.liquidaciones) ? contexto.liquidaciones : null;
  if (!liquidaciones) {
    const resLiq = await leerDatos(`view/liq?${queryLiq}`, opts);
    if (!resLiq?.operacionOk) {
      return {
        ok: false,
        inconsistencias: [],
        errorEjecucion:
          resLiq?.errmsg || "No se pudo consultar la nómina liquidada (view/liq) para validar cuentas.",
      };
    }
    liquidaciones = Array.isArray(resLiq.datos) ? resLiq.datos : [];
  }

  if (liquidaciones.length === 0) {
    return {
      ok: true,
      inconsistencias: [],
      totalEvaluados: 0,
      totalBloqueadosOmitidos: 0,
      fuenteCbu: null,
    };
  }

  // Enriquecer con NETO si view/liq no incluye la columna
  let filasEnriquecidas = liquidaciones;
  if (!liquidaciones.some((r) => extraerNeto(r) !== null)) {
    let resumenRows = Array.isArray(contexto.resumenSueldos) ? contexto.resumenSueldos : [];
    if (resumenRows.length === 0) {
      const resSueldos = await leerDatos(`view/resumenSueldos?${queryLiq}`, opts);
      if (resSueldos?.operacionOk && Array.isArray(resSueldos.datos) && resSueldos.datos.length > 0) {
        resumenRows = resSueldos.datos;
      } else {
        const resResumenLiq = await leerDatos(`repo/resumenLiq?${queryLiq}`, opts);
        if (resResumenLiq?.operacionOk && Array.isArray(resResumenLiq.datos)) {
          resumenRows = resResumenLiq.datos;
        }
      }
    }

    if (resumenRows.length > 0) {
      const mapaNetos = construirMapaResumen(resumenRows);
      filasEnriquecidas = liquidaciones.map((x) => {
        const rep = obtenerReparticionItem(x);
        const orden = obtenerOrdenItem(x);
        const doc = normalizarDoc(x.DOCUMENTO ?? x.PERSONADOCUMENTO);
        const match =
          (rep && orden && mapaNetos.porRepOrden.get(`${rep}-${orden}`)) ||
          (orden && mapaNetos.porOrden.get(orden)) ||
          (doc && mapaNetos.porDoc.get(doc)) ||
          null;
        return match ? { ...x, NETO: extraerNeto(match) } : x;
      });
    }
  }

  // 1. Si view/liq ya trae CBU, evaluamos directo
  if (tieneCampoCbu(filasEnriquecidas)) {
    return {
      ...evaluarFilasCbu(filasEnriquecidas, { clavesBloqueadas, fallbackRep }),
      fuenteCbu: "view/liq",
    };
  }

  // 2. Consultar datos bancarios vigentes en persona / view/personaLista
  const { personas, disponible, fuente } = await resolverPersonasConCbu(contexto, opts);
  if (disponible) {
    const mapaPersonas = construirMapaPersonas(personas);
    const filasConCbu = filasEnriquecidas.map((x) => {
      const pId = Number(x.PERSONAID ?? x.PersonaId ?? 0);
      const doc = normalizarDoc(x.DOCUMENTO ?? x.Documento);
      const pers =
        (pId > 0 && mapaPersonas.porId.get(pId)) ||
        (doc && mapaPersonas.porDoc.get(doc)) ||
        null;
      return pers
        ? {
            ...x,
            CBU: extraerCbu(pers),
            CUENTA: pers.CUENTA ?? pers.Cuenta ?? x.CUENTA ?? "",
          }
        : { ...x, CBU: "" };
    });

    return {
      ...evaluarFilasCbu(filasConCbu, { clavesBloqueadas, fallbackRep }),
      fuenteCbu: fuente,
    };
  }

  // 3. Último respaldo: view/detalleAcred si ya existiera una corrida previa
  const resDetalle = await leerDatos(`view/detalleAcred?${queryLey}`, opts);
  if (
    resDetalle?.operacionOk &&
    Array.isArray(resDetalle.datos) &&
    resDetalle.datos.length > 0 &&
    tieneCampoCbu(resDetalle.datos)
  ) {
    return {
      ...evaluarFilasCbu(resDetalle.datos, { clavesBloqueadas, fallbackRep }),
      fuenteCbu: "view/detalleAcred",
    };
  }

  return {
    ok: false,
    inconsistencias: [],
    totalEvaluados: 0,
    totalBloqueadosOmitidos: 0,
    fuenteCbu: null,
    errorEjecucion:
      "No se pudieron obtener los CBU bancarios desde la API (persona / view/personaLista) para validar las cuentas.",
  };
}

export const reglaCbusAcreditacion = {
  codigo: "VAL-002",
  id: "cbu-acreditacion",
  titulo: "CBU Faltante o Inválido en Acreditaciones",
  ambito: "acreditaciones",
  nivel: "error",
  descripcion:
    "Agentes con neto a percibir mayor a $0 pero sin CBU bancario o con CBU de formato/dígito verificador inválido.",
  sugerencia: "Actualizar la cuenta o CBU de acreditación del agente en Agentes y Legajos.",
  rutaSugerida: "/agentes",

  async ejecutar(contexto = {}) {
    if (contexto.preAcreditacion) {
      return evaluarPreAcreditacion(contexto);
    }

    const queryLey = contexto.store?.filterStringLey || contexto.queryStrLey || contexto.queryStr || "";
    const opts = contexto.signal ? { signal: contexto.signal } : {};
    const fallbackRep = Number(contexto.store?.serverIdRep) || 400;
    const clavesBloqueadas = construirSetClavesBloqueadas(contexto.clavesBloqueadas);

    const res = await leerDatos(`view/detalleAcred?${queryLey}`, opts);
    if (res?.operacionOk && Array.isArray(res.datos) && res.datos.length > 0) {
      return {
        ...evaluarFilasCbu(res.datos, { clavesBloqueadas, fallbackRep }),
        fuenteCbu: "view/detalleAcred",
      };
    }

    // Si detalleAcred aún está vacío (antes de generar acreditación), intentar pre-validación
    const queryLiq = contexto.store?.filterString || contexto.queryStr || "";
    if (queryLiq) {
      const resLiq = await leerDatos(`view/liq?${queryLiq}`, opts);
      if (resLiq?.operacionOk && Array.isArray(resLiq.datos) && resLiq.datos.length > 0) {
        return evaluarPreAcreditacion({
          ...contexto,
          preAcreditacion: true,
          liquidaciones: resLiq.datos,
        });
      }
    }

    return {
      ok: true,
      inconsistencias: [],
      totalEvaluados: 0,
      totalBloqueadosOmitidos: 0,
      fuenteCbu: null,
    };
  },
};
