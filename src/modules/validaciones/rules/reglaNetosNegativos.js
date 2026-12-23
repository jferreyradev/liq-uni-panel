import { leerDatos } from "@/shared/services/apiService";
import { obtenerReparticionItem, obtenerOrdenItem } from "@/modules/acreditaciones/utils/estadoBloqueo";

function extraerNumero(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const num = Number(valor);
  return Number.isFinite(num) ? num : null;
}

function normalizarDoc(valor) {
  return String(valor ?? "").replace(/\D/g, "").trim();
}

function obtenerNetoFila(row) {
  if (!row || typeof row !== "object") return null;
  return extraerNumero(row.NETO ?? row.Neto ?? row.neto);
}

function obtenerHaberesFila(row) {
  if (!row || typeof row !== "object") return 0;
  const directo = extraerNumero(row.HABERES ?? row.Haberes);
  if (directo !== null) return directo;
  const conAp = extraerNumero(row.HABCONAP ?? row.SUJETOAPORTE) || 0;
  const sinAp = extraerNumero(row.HABSINAP ?? row.EXCENTOAPORTE) || 0;
  const asig = extraerNumero(row.ASIGNFAM) || 0;
  return conAp + sinAp + asig;
}

function obtenerRetencionesFila(row) {
  if (!row || typeof row !== "object") return 0;
  const directo = extraerNumero(row.RETENCIONES ?? row.Retenciones ?? row.RETEN);
  if (directo !== null) return directo;
  const ley = extraerNumero(row.DESCLEY ?? row.DESCUENTOSLEY) || 0;
  const varios = extraerNumero(row.DESCVARIOS ?? row.DESCUENTOSVARIOS) || 0;
  return ley + varios;
}

function separarApenom(row) {
  const apellido = row.APELLIDO ?? row.Apellido ?? row.PERSONAAPELLIDO ?? "";
  const nombre = row.NOMBRE ?? row.Nombre ?? row.PERSONANOMBRE ?? "";
  if (apellido || nombre) return { apellido, nombre };
  const apenom = String(row.APENOM ?? row.APELLIDOYNOMBRE ?? "").trim();
  if (!apenom) return { apellido: "", nombre: "" };
  const partes = apenom.split(",");
  if (partes.length >= 2) {
    return { apellido: partes[0].trim(), nombre: partes.slice(1).join(",").trim() };
  }
  return { apellido: apenom, nombre: "" };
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

async function obtenerFilasResumenNetos(query, contexto = {}) {
  if (Array.isArray(contexto.resumenSueldos) && contexto.resumenSueldos.length > 0) {
    return { datos: contexto.resumenSueldos, fuente: "resumenSueldos" };
  }

  const opts = contexto.signal ? { signal: contexto.signal } : {};
  const resSueldos = await leerDatos(`view/resumenSueldos?${query}`, opts);
  if (resSueldos?.operacionOk && Array.isArray(resSueldos.datos) && resSueldos.datos.length > 0) {
    return { datos: resSueldos.datos, fuente: "view/resumenSueldos" };
  }

  const resLiq = await leerDatos(`repo/resumenLiq?${query}`, opts);
  if (resLiq?.operacionOk && Array.isArray(resLiq.datos) && resLiq.datos.length > 0) {
    return { datos: resLiq.datos, fuente: "repo/resumenLiq" };
  }

  return { datos: [], fuente: null };
}

export const reglaNetosNegativos = {
  codigo: "VAL-001",
  id: "netos-negativos",
  titulo: "Netos Negativos o Cero",
  ambito: "liquidaciones",
  nivel: "error",
  descripcion: "Agentes liquidados con importe neto menor o igual a $0 en el período activo.",
  sugerencia: "Verificar retenciones y conceptos descontados al agente en Conceptos del Cargo.",
  rutaSugerida: "/conceptos",

  async ejecutar(contexto = {}) {
    const query = contexto.store?.filterString || contexto.queryStr || "";
    const opts = contexto.signal ? { signal: contexto.signal } : {};

    let baseRows = Array.isArray(contexto.liquidaciones) ? contexto.liquidaciones : null;
    if (!baseRows) {
      const res = await leerDatos(`view/liq?${query}`, opts);
      baseRows = res?.operacionOk && Array.isArray(res.datos) ? res.datos : [];
    }

    const tieneNetoEnBase = baseRows.some((x) => obtenerNetoFila(x) !== null);
    let filasEvaluar = baseRows;
    let fuenteNetos = tieneNetoEnBase ? "view/liq" : null;

    if (!tieneNetoEnBase && (baseRows.length > 0 || contexto.preAcreditacion)) {
      const { datos: resumenRows, fuente } = await obtenerFilasResumenNetos(query, contexto);
      if (resumenRows.length > 0) {
        fuenteNetos = fuente;
        if (baseRows.length === 0) {
          filasEvaluar = resumenRows;
        } else {
          const mapa = construirMapaResumen(resumenRows);
          filasEvaluar = baseRows.map((x) => {
            const rep = obtenerReparticionItem(x);
            const orden = obtenerOrdenItem(x);
            const doc = normalizarDoc(x.DOCUMENTO ?? x.PERSONADOCUMENTO);
            const match =
              (rep && orden && mapa.porRepOrden.get(`${rep}-${orden}`)) ||
              (orden && mapa.porOrden.get(orden)) ||
              (doc && mapa.porDoc.get(doc)) ||
              null;
            if (!match) return x;
            return {
              ...x,
              NETO: obtenerNetoFila(match),
              HABERES: obtenerHaberesFila(match),
              RETENCIONES: obtenerRetencionesFila(match),
            };
          });
        }
      }
    }

    if (!Array.isArray(filasEvaluar) || filasEvaluar.length === 0) {
      return {
        ok: true,
        inconsistencias: [],
        totalNegativos: 0,
        totalCero: 0,
        fuenteNetos,
      };
    }

    let totalNegativos = 0;
    let totalCero = 0;

    const inconsistencias = filasEvaluar
      .filter((x) => {
        const neto = obtenerNetoFila(x);
        return neto !== null && neto <= 0;
      })
      .map((x) => {
        const neto = obtenerNetoFila(x) ?? 0;
        const esNegativo = neto < 0;
        if (esNegativo) totalNegativos++;
        else totalCero++;

        const { apellido, nombre } = separarApenom(x);
        const documento = x.DOCUMENTO ?? x.PERSONADOCUMENTO ?? x.Documento;

        return {
          codigo: "VAL-001",
          reparticionId: obtenerReparticionItem(x) || null,
          documento,
          apellido,
          nombre,
          orden: obtenerOrdenItem(x) || x.ORDEN,
          cuil: x.PERSONACUIL || x.CUIL || "",
          neto,
          esNegativo,
          haberes: obtenerHaberesFila(x),
          retenciones: obtenerRetencionesFila(x),
          valorObservado: `$ ${neto.toLocaleString("es-AR", { minimumFractionDigits: 2 })}`,
          motivo: esNegativo
            ? "Haber neto negativo (< $0): los descuentos superan los haberes"
            : "Haber neto en cero ($0) (impide el cobro normal del sueldo)",
          sugerencia: "Verificar y ajustar descuentos excesivos en Conceptos del Cargo",
          rutaSugerida: "/conceptos",
        };
      });

    return {
      ok: inconsistencias.length === 0,
      inconsistencias,
      totalNegativos,
      totalCero,
      fuenteNetos,
    };
  },
};
