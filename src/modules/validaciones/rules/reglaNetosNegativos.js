import { leerDatos } from "@/shared/services/apiService";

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
    const res = await leerDatos(`view/liq?${query}`);
    if (!res.operacionOk || !Array.isArray(res.datos)) {
      return { ok: true, inconsistencias: [] };
    }

    const inconsistencias = res.datos
      .filter((x) => {
        const neto = Number(x.NETO);
        return !isNaN(neto) && neto <= 0;
      })
      .map((x) => ({
        codigo: "VAL-001",
        documento: x.DOCUMENTO,
        apellido: x.APELLIDO,
        nombre: x.NOMBRE,
        orden: x.ORDEN,
        cuil: x.PERSONACUIL || x.CUIL,
        neto: Number(x.NETO) || 0,
        haberes: Number(x.HABERES) || 0,
        retenciones: Number(x.RETENCIONES) || 0,
        valorObservado: `$ ${Number(x.NETO || 0).toLocaleString("es-AR", { minimumFractionDigits: 2 })}`,
        motivo: "Haber neto menor o igual a cero (impide el cobro normal del sueldo)",
        sugerencia: "Verificar y ajustar descuentos excesivos en Conceptos del Cargo",
        rutaSugerida: "/conceptos",
      }));

    return {
      ok: inconsistencias.length === 0,
      inconsistencias,
    };
  },
};
