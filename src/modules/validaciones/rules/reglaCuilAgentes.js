import { leerDatos } from "@/shared/services/apiService";
import { esCuilValido } from "../entradas/cuil.js";

export const reglaCuilAgentes = {
  codigo: "VAL-003",
  id: "cuil-agentes",
  titulo: "CUIL Faltante o Inválido",
  ambito: "agentes",
  nivel: "warning",
  descripcion: "Agentes liquidados con CUIL nulo, longitud distinta de 11 dígitos o formato erróneo.",
  sugerencia: "Completar o corregir el CUIL en el legajo del agente.",
  rutaSugerida: "/agentes",

  async ejecutar(contexto = {}) {
    const query = contexto.store?.filterString || contexto.queryStr || "";
    const res = await leerDatos(`view/liq?${query}`);
    if (!res.operacionOk || !Array.isArray(res.datos)) {
      return { ok: true, inconsistencias: [] };
    }

    const vistos = new Set();
    const inconsistencias = [];

    for (const x of res.datos) {
      const doc = x.DOCUMENTO;
      if (vistos.has(doc)) continue; // evitar duplicar si tiene varios cargos en la misma liq
      vistos.add(doc);

      const cuilRaw = String(x.PERSONACUIL || x.CUIL || "").replace(/[-\s]/g, "").trim();
      let motivo = null;

      if (!cuilRaw || cuilRaw === "0") {
        motivo = "CUIL ausente o en cero";
      } else if (cuilRaw.length !== 11) {
        motivo = `CUIL con longitud incorrecta (${cuilRaw.length} dígitos, debe tener 11)`;
      } else if (!esCuilValido(cuilRaw)) {
        motivo = "Dígito verificador de CUIL incorrecto (Módulo 11)";
      }

      if (motivo) {
        inconsistencias.push({
          codigo: "VAL-003",
          documento: x.DOCUMENTO,
          apellido: x.APELLIDO,
          nombre: x.NOMBRE,
          orden: x.ORDEN,
          cuil: cuilRaw || "(Vacío)",
          valorObservado: cuilRaw ? `CUIL: ${cuilRaw}` : "(Sin CUIL)",
          motivo,
          sugerencia: "Corregir el CUIL con el prefijo y dígito verificador correcto en Agentes",
          rutaSugerida: "/agentes",
        });
      }
    }

    return {
      ok: inconsistencias.length === 0,
      inconsistencias,
    };
  },
};
