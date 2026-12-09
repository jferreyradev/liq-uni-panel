// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

import LiquidacionesDDJJ from "../components/LiquidacionesDDJJ.vue";
import DDJJResumenDJ from "../components/DDJJResumenDJ.vue";

const mockLeerDatos = vi.fn();
const mockEjecutarSP = vi.fn();
const mockDescargaTXT = vi.fn();

vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
  ejecutarSP: (...args) => mockEjecutarSP(...args),
  descargaTXT: (...args) => mockDescargaTXT(...args),
}));

describe("Previsional — detección real de errores en ejecutarSP", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mockLeerDatos.mockResolvedValue({ operacionOk: true, datos: [] });
  });

  it("LiquidacionesDDJJ no muestra éxito cuando ejecutarSP falla con HTTP 500 aunque valorSalida sea 0", async () => {
    mockEjecutarSP.mockResolvedValueOnce({
      operacionOk: false,
      estado: 500,
      valorError: -1,
      valorSalida: 0,
      errorMsg: "Error HTTP 500 al incluir liquidación",
      errmsg: "Error HTTP 500 al incluir liquidación",
    });

    const wrapper = mount(LiquidacionesDDJJ, {
      props: { periodo: "04/2026" },
    });
    await flushPromises();

    const res = await wrapper.vm.grabarSP({ IdLiq: 1 });
    await flushPromises();

    expect(res).not.toBe("OK");
    expect(wrapper.text()).toContain("Error HTTP 500 al incluir liquidación");
    expect(wrapper.text()).not.toContain("Se agregó la liquidación");
  });

  it("DDJJResumenDJ no muestra éxito cuando sp/djPrevCargaResumen falla con HTTP 500 y valorSalida=0", async () => {
    mockEjecutarSP.mockResolvedValueOnce({
      operacionOk: false,
      estado: 500,
      valorError: -1,
      valorSalida: 0,
      errorMsg: "Error ORA al cargar resumen DDJJ",
      errmsg: "Error ORA al cargar resumen DDJJ",
    });

    const wrapper = mount(DDJJResumenDJ, {
      props: { periodo: "04/2026" },
    });
    await flushPromises();

    const res = await wrapper.vm.procesaDDJJ();
    await flushPromises();

    expect(res).toBe("ERROR");
    expect(mockEjecutarSP).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("Error ORA al cargar resumen DDJJ");
    expect(wrapper.text()).not.toContain("Se actualizaron los datos de DDJJ");
  });
});
