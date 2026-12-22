// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  obtenerValorBloqueo,
  esRegistroBloqueado,
  etiquetaEstadoBloqueo,
  obtenerReparticionItem,
  obtenerOrdenItem,
  obtenerClaveCargoRep,
  obtenerClaveAcreditacion,
  resumirAcreditaciones,
  claveContextoBloqueos,
  leerBloqueosLocales,
  registrarBloqueoLocal,
  eliminarBloqueoLocal,
  limpiarBloqueosLocales,
  describirModalidadBloqueo,
} from "../utils/estadoBloqueo";

describe("estadoBloqueo - Utilidades de bloqueo de acreditaciones", () => {
  let storageData = {};
  const mockStorage = {
    getItem: (key) => (key in storageData ? storageData[key] : null),
    setItem: (key, val) => {
      storageData[key] = String(val);
    },
    removeItem: (key) => {
      delete storageData[key];
    },
    clear: () => {
      storageData = {};
    },
  };

  beforeEach(() => {
    storageData = {};
    vi.stubGlobal("localStorage", mockStorage);
    if (typeof window !== "undefined") {
      window.localStorage = mockStorage;
    }
  });

  describe("esRegistroBloqueado y etiquetaEstadoBloqueo", () => {
    it("interpreta correctamente valores numéricos, booleanos y textos de Oracle", () => {
      // Valores bloqueados
      expect(esRegistroBloqueado(1)).toBe(true);
      expect(esRegistroBloqueado("1")).toBe(true);
      expect(esRegistroBloqueado(true)).toBe(true);
      expect(esRegistroBloqueado("S")).toBe(true);
      expect(esRegistroBloqueado("SI")).toBe(true);
      expect(esRegistroBloqueado("Sí")).toBe(true);
      expect(esRegistroBloqueado("BLOQUEADO")).toBe(true);
      expect(esRegistroBloqueado("No acreditar")).toBe(true);
      expect(esRegistroBloqueado("Retenido")).toBe(true);
      expect(esRegistroBloqueado("Excluido")).toBe(true);

      // Valores activos / no bloqueados
      expect(esRegistroBloqueado(0)).toBe(false);
      expect(esRegistroBloqueado("0")).toBe(false);
      expect(esRegistroBloqueado(false)).toBe(false);
      expect(esRegistroBloqueado("N")).toBe(false);
      expect(esRegistroBloqueado("NO")).toBe(false);
      expect(esRegistroBloqueado("ACTIVO")).toBe(false);
      expect(esRegistroBloqueado("SIN BLOQUEO")).toBe(false);
      expect(esRegistroBloqueado("NO BLOQUEADO")).toBe(false);
      expect(esRegistroBloqueado("DESBLOQUEADO")).toBe(false);
      expect(esRegistroBloqueado(null)).toBe(false);
      expect(esRegistroBloqueado(undefined)).toBe(false);
      expect(esRegistroBloqueado("")).toBe(false);
    });

    it("detecta distintos alias de columna en objetos de liquidación/acreditación", () => {
      expect(obtenerValorBloqueo({ Bloq: 1 })).toBe(1);
      expect(obtenerValorBloqueo({ BLOQ: "SI" })).toBe("SI");
      expect(obtenerValorBloqueo({ BLOQUEADO: "BLOQUEADO" })).toBe("BLOQUEADO");
      expect(obtenerValorBloqueo({ CTABLOQ: 1 })).toBe(1);

      expect(esRegistroBloqueado({ Bloq: 1 })).toBe(true);
      expect(esRegistroBloqueado({ BLOQ: "BLOQUEADO" })).toBe(true);
      expect(esRegistroBloqueado({ BLOQ: "SIN BLOQUEO" })).toBe(false);
      expect(esRegistroBloqueado({ CTABLOQ: 0 })).toBe(false);

      expect(etiquetaEstadoBloqueo({ BLOQ: 1 })).toBe("BLOQUEADO");
      expect(etiquetaEstadoBloqueo({ BLOQ: "SIN BLOQUEO" })).toBe("ACTIVO");
    });
  });

  describe("Claves compuestas y resumen de acreditaciones", () => {
    it("genera claves distintas para el mismo Orden en distintas reparticiones (400 vs 401)", () => {
      const item400 = { REPARTICIONID: 400, ORDEN: 55, LIQUIDACIONID: 1001 };
      const item401 = { REPARTICIONID: 401, ORDEN: 55, LIQUIDACIONID: 1002 };

      expect(obtenerReparticionItem(item400)).toBe(400);
      expect(obtenerOrdenItem(item400)).toBe(55);
      expect(obtenerClaveCargoRep(item400)).toBe("400-55");
      expect(obtenerClaveCargoRep(item401)).toBe("401-55");
      expect(obtenerClaveCargoRep(item400)).not.toBe(obtenerClaveCargoRep(item401));

      expect(obtenerClaveAcreditacion(item400)).toBe("400-55-1001");
      expect(obtenerClaveAcreditacion(item401)).toBe("401-55-1002");
      expect(obtenerClaveAcreditacion(item400)).not.toBe(obtenerClaveAcreditacion(item401));
    });

    it("calcula cantidades e importes netos separados entre activos y bloqueados", () => {
      const resumen = resumirAcreditaciones([
        { ORDEN: 1, NETO: 1000, BLOQ: 0 },
        { ORDEN: 2, Neto: 500, Bloq: "SIN BLOQUEO" },
        { ORDEN: 3, NETO: 300, BLOQ: 1 },
        { ORDEN: 4, Neto: 200, BLOQUEADO: "BLOQUEADO" },
      ]);

      expect(resumen).toEqual({
        total: 4,
        activos: 2,
        bloqueados: 2,
        netoTotal: 2000,
        netoActivos: 1500,
        netoBloqueados: 500,
      });
    });
  });

  describe("Persistencia local de bloqueos por contexto", () => {
    const ctxMensual = { periodoDMY: "01/09/2026", tipoliq: 1, nroadi: 0 };
    const ctxSac = { periodoDMY: "01/09/2026", tipoliq: 2, nroadi: 0 };
    const cargo = {
      REPARTICIONID: 400,
      ORDEN: 914,
      DOCUMENTO: 14039193,
      APELLIDO: "MOLINA",
      NOMBRE: "M. AGUSTINA",
    };

    it("registra, acumula modalidades (Efectivo/Ley), aísla por contexto y elimina bloqueos", () => {
      expect(claveContextoBloqueos(ctxMensual)).not.toBe(claveContextoBloqueos(ctxSac));

      // Bloquear en Efectivo (0)
      registrarBloqueoLocal(ctxMensual, cargo, 0);
      let mapa = leerBloqueosLocales(ctxMensual);
      expect(mapa["400-914"]).toMatchObject({
        rep: 400,
        orden: 914,
        apellido: "MOLINA",
        efectivo: true,
        ley: false,
      });
      expect(describirModalidadBloqueo(mapa["400-914"])).toBe("Efectivo (0)");
      expect(leerBloqueosLocales(ctxSac)).toEqual({});

      // Agregar bloqueo en Ley Especial (1) sobre el mismo cargo
      registrarBloqueoLocal(ctxMensual, cargo, 1);
      mapa = leerBloqueosLocales(ctxMensual);
      expect(mapa["400-914"]).toMatchObject({ efectivo: true, ley: true });
      expect(describirModalidadBloqueo(mapa["400-914"])).toBe("Ambos (Efectivo y Ley)");

      // Desbloquear solo Efectivo (0) -> permanece bloqueado en Ley (1)
      eliminarBloqueoLocal(ctxMensual, cargo, 0);
      mapa = leerBloqueosLocales(ctxMensual);
      expect(mapa["400-914"]).toMatchObject({ efectivo: false, ley: true });
      expect(describirModalidadBloqueo(mapa["400-914"])).toBe("Ley Especial (1)");

      // Desbloquear también Ley (1) -> se elimina la entrada del mapa
      eliminarBloqueoLocal(ctxMensual, cargo, 1);
      expect(leerBloqueosLocales(ctxMensual)).toEqual({});
    });

    it("limpiarBloqueosLocales remueve todas las marcas del contexto activo", () => {
      registrarBloqueoLocal(ctxMensual, cargo, 0);
      expect(Object.keys(leerBloqueosLocales(ctxMensual))).toHaveLength(1);

      limpiarBloqueosLocales(ctxMensual);
      expect(leerBloqueosLocales(ctxMensual)).toEqual({});
    });
  });
});
