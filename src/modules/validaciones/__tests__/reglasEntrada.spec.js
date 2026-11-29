import { describe, it, expect } from "vitest";
import {
  esCbuValido,
  reglaCbu,
  esCuilValido,
  reglaCuil,
  reglaMontoPositivo,
  reglaMontoNoNegativo,
  reglaPorcentaje,
} from "../entradas/index.js";

describe("validaciones/entradas - Reglas para formularios", () => {
  describe("CBU", () => {
    it("acepta valores vacíos o nulos (para no pisar required)", () => {
      expect(esCbuValido("")).toBe(true);
      expect(esCbuValido(null)).toBe(true);
      expect(reglaCbu[0]("") === true).toBe(true);
      expect(reglaCbu[0](null) === true).toBe(true);
    });

    it("valida que tenga exactamente 22 dígitos numéricos", () => {
      expect(esCbuValido("0110123400000012345678")).toBe(true);
      expect(esCbuValido("12345")).toBe(false);
      expect(esCbuValido("011012340000001234567A")).toBe(false);

      expect(reglaCbu[0]("0110123400000012345678")).toBe(true);
      expect(typeof reglaCbu[0]("12345")).toBe("string");
      expect(typeof reglaCbu[0]("011012340000001234567A")).toBe("string");
    });
  });

  describe("CUIL", () => {
    it("acepta valores vacíos o nulos", () => {
      expect(esCuilValido("")).toBe(true);
      expect(esCuilValido(null)).toBe(true);
      expect(reglaCuil[0]("") === true).toBe(true);
    });

    it("valida que tenga 11 dígitos numéricos", () => {
      expect(esCuilValido("20301234568")).toBe(true);
      expect(esCuilValido("20-30123456-8")).toBe(true);
      expect(esCuilValido("123")).toBe(false);
      expect(esCuilValido("2030123456A")).toBe(false);

      expect(reglaCuil[0]("20301234568")).toBe(true);
      expect(typeof reglaCuil[0]("123")).toBe("string");
    });
  });

  describe("Importes y Porcentajes", () => {
    it("valida monto positivo (> 0)", () => {
      expect(reglaMontoPositivo[0](100)).toBe(true);
      expect(reglaMontoPositivo[0]("50.25")).toBe(true);
      expect(typeof reglaMontoPositivo[0](0)).toBe("string");
      expect(typeof reglaMontoPositivo[0](-10)).toBe("string");
    });

    it("valida monto no negativo (>= 0)", () => {
      expect(reglaMontoNoNegativo[0](0)).toBe(true);
      expect(reglaMontoNoNegativo[0](1500)).toBe(true);
      expect(typeof reglaMontoNoNegativo[0](-1)).toBe("string");
    });

    it("valida porcentaje entre 0 y 100", () => {
      expect(reglaPorcentaje[0](0)).toBe(true);
      expect(reglaPorcentaje[0](50)).toBe(true);
      expect(reglaPorcentaje[0](100)).toBe(true);
      expect(typeof reglaPorcentaje[0](-5)).toBe("string");
      expect(typeof reglaPorcentaje[0](105)).toBe("string");
    });
  });
});
