import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import {
  ValidacionesBadge,
  ValidacionesDialog,
  useValidaciones,
  reglasEntrada,
  esCbuValido,
  esCuilValido,
  validarRegla,
  validarAmbito,
  validarTodo,
  listarReglas,
} from "../index.js";

describe("validaciones/index - Barrel y exports públicos", () => {
  it("exporta todos los componentes y utilidades necesarios", () => {
    expect(ValidacionesBadge).toBeDefined();
    expect(ValidacionesDialog).toBeDefined();
    expect(useValidaciones).toBeDefined();
    expect(reglasEntrada).toBeDefined();
    expect(esCbuValido).toBeDefined();
    expect(esCuilValido).toBeDefined();
    expect(validarRegla).toBeDefined();
    expect(validarAmbito).toBeDefined();
    expect(validarTodo).toBeDefined();
    expect(listarReglas).toBeDefined();
  });

  it("renderiza ValidacionesBadge correctamente", () => {
    const wrapper = mount(ValidacionesBadge, {
      props: {
        resumen: {
          totalReglas: 4,
          totalErrores: 1,
          totalAdvertencias: 0,
          totalInconsistencias: 2,
        },
      },
    });

    expect(wrapper.text()).toContain("2 observacion(es)");
  });
});
