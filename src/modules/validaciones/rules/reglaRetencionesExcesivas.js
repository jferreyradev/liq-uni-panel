import { leerDatos } from "@/shared/services/apiService";

export const reglaRetencionesExcesivas = {
  codigo: "VAL-004",
  id: "retenciones-excesivas",
  titulo: "Retenciones Mayores que Haberes",
  ambito: "liquidaciones",
  nivel: "error",
  descripcion: "Casos donde el total de retenciones excede el total de haberes del agente.",
  sugerencia: "Revisar los conceptos de descuento y porcentajes aplicados.",
  rutaSugerida: "/conceptos",

  async ejecutar(contexto = {}) {
    const query = contexto.store?.filterString || contexto.queryStr || "";
    const res = await leerDatos(`view/liq?${query}`);
    if (!res.operacionOk || !Array.isArray(res.datos)) {
      return { ok: true, inconsistencias: [] };
    }

    const inconsistencias = res.datos
      .filter((x) => {
        const haberes = Number(x.HABERES) || 0;
        const retenciones = Number(x.RETENCIONES) || 0;
        return retenciones > haberes && haberes > 0;
      })
      .map((x) => ({
        codigo: "VAL-004",
        documento: x.DOCUMENTO,
        apellido: x.APELLIDO,
        nombre: x.NOMBRE,
        orden: x.ORDEN,
        cuil: x.PERSONACUIL || x.CUIL,
        neto: Number(x.NETO) || 0,
        haberes: Number(x.HABERES) || 0,
        retenciones: Number(x.RETENCIONES) || 0,
        valorObservado: `Retenciones ($ ${Number(x.RETENCIONES || 0).toLocaleString("es-AR", { minimumFractionDigits: 2 })}) > Haberes ($ ${Number(x.HABERES || 0).toLocaleString("es-AR", { minimumFractionDigits: 2 })})`,
        motivo: "El total de retenciones y descuentos supera el 100% de los haberes del agente",
        sugerencia: "Modificar o suspender los descuentos en Conceptos del Cargo para regularizar el neto",
        rutaSugerida: "/conceptos",
      }));

    return {
      ok: inconsistencias.length === 0,
      inconsistencias,
    };
  },
};
