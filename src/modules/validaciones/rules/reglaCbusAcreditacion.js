import { leerDatos } from "@/shared/services/apiService";
import { esCbuValido } from "../entradas/cbu.js";

export const reglaCbusAcreditacion = {
  codigo: "VAL-002",
  id: "cbu-acreditacion",
  titulo: "CBU Faltante o Inválido en Acreditaciones",
  ambito: "acreditaciones",
  nivel: "error",
  descripcion: "Agentes con neto a percibir mayor a $0 pero sin CBU bancario o con longitud distinta de 22 dígitos.",
  sugerencia: "Actualizar la cuenta o CBU de acreditación del agente en Agentes y Legajos.",
  rutaSugerida: "/agentes",

  async ejecutar(contexto = {}) {
    const query = contexto.store?.filterStringLey || contexto.queryStr || "";
    const res = await leerDatos(`view/detalleAcred?${query}`);
    if (!res.operacionOk || !Array.isArray(res.datos)) {
      return { ok: true, inconsistencias: [] };
    }

    const inconsistencias = res.datos
      .filter((x) => {
        const neto = Number(x.Neto ?? x.NETO) || 0;
        const cbu = String(x.CBU ?? x.cbu ?? "").trim();
        // Solo aplica si cobra neto positivo
        if (neto <= 0) return false;
        if (cbu.length === 0) return true;
        if (cbu.length !== 22 || !/^\d{22}$/.test(cbu)) return true;
        return !esCbuValido(cbu);
      })
      .map((x) => {
        const cbu = String(x.CBU ?? x.cbu ?? "").trim();
        let motivo = "CBU vacío (el banco rechazará la acreditación)";
        if (cbu.length > 0 && cbu.length !== 22) {
          motivo = `Longitud inválida: ${cbu.length} dígitos (debe tener exactamente 22)`;
        } else if (cbu.length === 22) {
          motivo = "Dígito verificador de CBU bancario inválido";
        }

        return {
          codigo: "VAL-002",
          documento: x.DOCUMENTO || x.CUIL || x.cuil,
          apellido: x.Apellido ?? x.APELLIDO,
          nombre: x.Nombre ?? x.NOMBRE,
          orden: x.Orden ?? x.ORDEN,
          cuil: x.CUIL ?? x.cuil,
          neto: Number(x.Neto ?? x.NETO) || 0,
          valorObservado: cbu ? `CBU: ${cbu}` : "(Vacío)",
          motivo,
          sugerencia: "Cargar o corregir el CBU bancario de 22 dígitos en el legajo del agente",
          rutaSugerida: "/agentes",
        };
      });

    return {
      ok: inconsistencias.length === 0,
      inconsistencias,
    };
  },
};
