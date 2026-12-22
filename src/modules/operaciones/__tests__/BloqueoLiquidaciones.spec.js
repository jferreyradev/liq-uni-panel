// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import BloqueoLiquidaciones from "../components/BloqueoLiquidaciones.vue";

const mockUseFetch = vi.fn();
const mockEjecutarSP = vi.fn();
const mockLeerDatos = vi.fn();

vi.mock("@/composables/useFetch", () => ({
  useFetch: (...args) => mockUseFetch(...args),
}));

vi.mock("@/shared/services/apiService", () => ({
  ejecutarSP: (...args) => mockEjecutarSP(...args),
  leerDatos: (...args) => mockLeerDatos(...args),
}));

vi.mock("@/stores/filterStore", () => ({
  useFilterStore: () => ({
    filterString: "Periodo=01/09/2026&TipoLiquidacionId=1&GrupoAdicionalId=0",
    periodoString: "Septiembre - 2026",
    periodoDMY: "01/09/2026",
    liqString: "Mensual-0 Septiembre-2026",
    tipoliq: 1,
    nroadi: 0,
    ley: 0,
    month: "09",
    year: 2026,
    serverIdRep: 400,
  }),
}));

vi.mock("@/composables/useEndPoints", () => ({
  useEndPoints: () => ({
    apiBase: { value: "https://api.test" },
    buildApiHeaders: () => ({ "x-project-key": "concepcion" }),
    getBoletasHeaders: () => ({ "x-project-key": "concepcion" }),
  }),
}));

const mockItems = [
  {
    PERSONAID: 526,
    DOCUMENTO: 14039193,
    APELLIDO: "MOLINA",
    NOMBRE: "M. AGUSTINA",
    PERSONACUIL: 27140391935,
    CARGOID: 526,
    REPARTICIONID: 400,
    ORDEN: 914,
    AFILIADO: 193895,
    TIPOEMPLEOID: 1,
    SITUACIONREVISTAID: 1,
    LIQUIDACIONID: 68119,
    PERIODO: "2026-09-01T03:00:00.000Z",
    FECHADEV: "2026-09-01T03:00:00.000Z",
    TIPOLIQUIDACIONID: 1,
    TIPOLIQUIDACIONDESCRIPCION: "MENSUAL",
    GRUPOADICIONALID: 0,
    UNIORG: 3,
  },
  {
    PERSONAID: 528,
    DOCUMENTO: 20239637,
    APELLIDO: "GONZALEZ",
    NOMBRE: "JUAN PABLO",
    PERSONACUIL: 20202396373,
    CARGOID: 528,
    REPARTICIONID: 400,
    ORDEN: 924,
    AFILIADO: 0,
    TIPOEMPLEOID: 1,
    SITUACIONREVISTAID: 1,
    LIQUIDACIONID: 68121,
    PERIODO: "2026-09-01T03:00:00.000Z",
    FECHADEV: "2026-09-01T03:00:00.000Z",
    TIPOLIQUIDACIONID: 1,
    TIPOLIQUIDACIONDESCRIPCION: "MENSUAL",
    GRUPOADICIONALID: 0,
    UNIORG: 2,
  },
];

describe("BloqueoLiquidaciones - Componente Principal de Bloqueo", () => {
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
    vi.clearAllMocks();
    storageData = {};
    vi.stubGlobal("localStorage", mockStorage);
    if (typeof window !== "undefined") {
      window.localStorage = mockStorage;
    }
    mockUseFetch.mockReturnValue({
      data: ref([...mockItems]),
      error: ref(null),
      isPending: ref(false),
    });
    mockEjecutarSP.mockResolvedValue({
      operacionOk: true,
      valorError: 0,
      valorSalida: 0,
      errorMsg: "",
      estado: 200,
      out: { vError: 0, vErrorMsg: "" },
    });
  });

  it("renderiza el título destacado y la barra de búsqueda de cargo sin opción de desbloqueo", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    expect(wrapper.text()).toContain("Bloqueo de Liquidaciones para Acreditación Bancaria");
    expect(wrapper.text()).toContain("sp/fn_bloquearCtaBco");
    expect(wrapper.text()).not.toContain("sp/fn_desbloquearCtaBco");
    expect(wrapper.text()).not.toContain("Desbloquear");
    expect(wrapper.text()).toContain("Buscar cargo");
    expect(wrapper.text()).toContain("Bloquear como:");
  });

  it("consulta view/liq usando store.filterString sin imponer ReparticionId en la URL", async () => {
    mount(BloqueoLiquidaciones);
    await flushPromises();

    expect(mockUseFetch).toHaveBeenCalled();
    const getUrlFn = mockUseFetch.mock.calls[0][0];
    const generatedUrl = getUrlFn();
    expect(generatedUrl).toBe(
      "https://api.test/api/view/liq?Periodo=01/09/2026&TipoLiquidacionId=1&GrupoAdicionalId=0&sort={\"Orden\":\"asc\"}"
    );
    expect(generatedUrl).not.toContain("ReparticionId=");
  });

  it("permite cambiar el modo de bloqueo entre Efectivo (0), Ley (1) y Ambos (2)", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    expect(wrapper.vm.modoBloqueoEsLey).toBe(0);
    wrapper.vm.cambiarModoBloqueo(1);
    expect(wrapper.vm.modoBloqueoEsLey).toBe(1);
    expect(wrapper.vm.descripcionModoBloqueo).toBe("Ley Especial (vESLEY = 1)");

    wrapper.vm.cambiarModoBloqueo(2);
    expect(wrapper.vm.modoBloqueoEsLey).toBe(2);
    expect(wrapper.vm.descripcionModoBloqueo).toBe("Ambos (Efectivo y Ley)");
  });

  it("permite bloquear una liquidación individual vía sp/fn_bloquearCtaBco", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    expect(wrapper.vm.mostrarDialogoBloqueo).toBe(true);
    expect(wrapper.vm.itemsABloquear).toHaveLength(1);

    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledWith(
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 914,
        vTIPOLIQ: 1,
        vNROADI: 0,
        vPERIODO: "2026-09-01T03:00:00.000Z",
        vVTO: "2026-09-01T03:00:00.000Z",
        vESLEY: 0,
      })
    );
    expect(wrapper.vm.mostrarAlert).toBe(true);
    expect(wrapper.vm.alertTipo).toBe("success");
  });

  it("reporta error de negocio cuando los valores de salida indican vError distinto de 0", async () => {
    mockEjecutarSP.mockResolvedValueOnce({
      operacionOk: true,
      valorError: 2,
      errorMsg: "No existe acreditación para el cargo indicado",
      out: { vError: 2, vErrorMsg: "No existe acreditación para el cargo indicado" },
    });

    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(wrapper.vm.mostrarAlert).toBe(true);
    expect(wrapper.vm.alertTipo).toBe("error");
    expect(wrapper.vm.alertMensaje).toContain("Código 2");
    expect(wrapper.vm.alertMensaje).toContain("No existe acreditación para el cargo indicado");
  });

  it("permite seleccionar múltiples liquidaciones y forzar bloqueo para Ley Especial (vESLEY: 1)", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.seleccionados = [...mockItems];
    wrapper.vm.abrirConfirmacionMultiple();

    expect(wrapper.vm.mostrarDialogoBloqueo).toBe(true);
    expect(wrapper.vm.itemsABloquear).toHaveLength(2);

    wrapper.vm.modoBloqueoEsLey = 1;
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledTimes(2);
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      1,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vORDEN: 914,
        vESLEY: 1,
      })
    );
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      2,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vORDEN: 924,
        vESLEY: 1,
      })
    );
  });

  it("permite bloquear para ambos (Efectivo y Ley Especial) ejecutando 2 llamadas por liquidación", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    wrapper.vm.modoBloqueoEsLey = 2; // Ambos

    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledTimes(2);
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      1,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vORDEN: 914,
        vESLEY: 0,
      })
    );
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      2,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vORDEN: 914,
        vESLEY: 1,
      })
    );
  });

  it("permite bloquear otros TipoLiq (ej. SAC=2) y detalla por modalidad cuando una de las llamadas de Ambos falla", async () => {
    const itemSac = {
      ...mockItems[0],
      ORDEN: 1027,
      TIPOLIQUIDACIONID: 2,
      TIPOLIQUIDACIONDESCRIPCION: "SAC",
      GRUPOADICIONALID: 0,
    };

    mockEjecutarSP
      .mockResolvedValueOnce({
        operacionOk: true,
        valorError: 0,
        valorSalida: 0,
        errorMsg: "Operación realizada con éxito.",
        out: { ValorSalida: "0", ValorError: "Operación realizada con éxito." },
      })
      .mockResolvedValueOnce({
        operacionOk: false,
        valorError: 2,
        valorSalida: 2,
        errorMsg: "No existe acreditación en Ley para este cargo",
        out: { ValorSalida: "2", ValorError: "No existe acreditación en Ley para este cargo" },
      });

    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(itemSac);
    wrapper.vm.modoBloqueoEsLey = 2; // Ambos (0 y 1)
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      1,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({ vORDEN: 1027, vTIPOLIQ: 2, vESLEY: 0 })
    );
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      2,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({ vORDEN: 1027, vTIPOLIQ: 2, vESLEY: 1 })
    );
    expect(wrapper.vm.alertTipo).toBe("warning");
    expect(wrapper.vm.alertMensaje).toContain("Orden #1027 [Ley (1)]");
    expect(wrapper.vm.alertMensaje).toContain("No existe acreditación en Ley para este cargo");
  });

  it("buscarCargoDirecto consulta view/cargo filtrando por TipoLiquidacionId activo con fallback sin tipo", async () => {
    mockLeerDatos
      .mockResolvedValueOnce({ operacionOk: true, datos: [] })
      .mockResolvedValueOnce({
        operacionOk: true,
        datos: [
          {
            ID: 77,
            ORDEN: 1027,
            REPARTICIONID: 400,
            PERSONADOCUMENTO: "20111222",
            PERSONAAPELLIDO: "PEREZ",
            PERSONANOMBRE: "JUAN",
          },
        ],
      });

    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.busquedaDirectaTexto = "1027";
    await wrapper.vm.buscarCargoDirecto();
    await flushPromises();

    expect(mockLeerDatos).toHaveBeenNthCalledWith(1, "view/cargo", {
      query: { EstadoCargoId: 1, Orden: "1027", TipoLiquidacionId: 1 },
    });
    expect(mockLeerDatos).toHaveBeenNthCalledWith(2, "view/cargo", {
      query: { EstadoCargoId: 1, Orden: "1027" },
    });
    expect(wrapper.vm.cargoDirectoEncontrado?.ORDEN).toBe(1027);
  });

  it("muestra claramente los cargos tildados a bloquear antes de confirmar", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.seleccionados = [mockItems[0]];
    await flushPromises();

    expect(wrapper.text()).toContain("Vas a bloquear 1 cargo(s)");
    expect(wrapper.text()).toContain("MOLINA");
    expect(wrapper.vm.getRowProps({ item: mockItems[0] })).toEqual({
      class: "fila-seleccionada-bloqueo",
    });

    const emisiones = wrapper.emitted("bloqueos-actualizados");
    expect(emisiones).toBeTruthy();
    const ultimaEmision = emisiones.at(-1)[0];
    expect(ultimaEmision.seleccionadosCount).toBe(1);
    expect(ultimaEmision.total).toBe(0);
  });

  it("persiste y muestra los cargos bloqueados localmente tras confirmar, permite filtrar y sobrevive al remontaje", async () => {
    const wrapper = mount(BloqueoLiquidaciones);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    wrapper.vm.modoBloqueoEsLey = 2; // Ambos (Efectivo y Ley)
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(wrapper.vm.estaBloqueadoItem(mockItems[0])).toBe(true);
    expect(wrapper.vm.estaBloqueadoItem(mockItems[1])).toBe(false);
    expect(wrapper.vm.getRowProps({ item: mockItems[0] })).toEqual({
      class: "fila-bloqueada",
    });
    expect(wrapper.vm.cargosBloqueadosLista).toHaveLength(1);
    expect(wrapper.text()).toContain("Cargos bloqueados para esta acreditación (1)");

    // Filtro rápido "Solo bloqueados"
    wrapper.vm.filtroEstadoBloqueo = "bloqueados";
    expect(wrapper.vm.itemsLiquidacion).toHaveLength(1);
    expect(wrapper.vm.itemsLiquidacion[0].ORDEN).toBe(914);

    // Emisión reactiva hacia OperacionAcreditaciones
    const ultimaEmision = wrapper.emitted("bloqueos-actualizados").at(-1)[0];
    expect(ultimaEmision.total).toBe(1);
    expect(ultimaEmision.efectivo).toBe(1);
    expect(ultimaEmision.ley).toBe(1);

    // Al remontar el componente en el mismo período/tipo/adicional recuerda el bloqueo
    const wrapper2 = mount(BloqueoLiquidaciones);
    await flushPromises();
    expect(wrapper2.vm.estaBloqueadoItem(mockItems[0])).toBe(true);
    expect(wrapper2.vm.cargosBloqueadosLista).toHaveLength(1);

    // Limpiar marcas locales resetea el estado visual local
    wrapper2.vm.limpiarMarcasLocales();
    expect(wrapper2.vm.estaBloqueadoItem(mockItems[0])).toBe(false);
    expect(wrapper2.vm.cargosBloqueadosLista).toHaveLength(0);
  });
});
