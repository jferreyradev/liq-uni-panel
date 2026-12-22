// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import ResumenAcredDetalle from "../components/ResumenAcredDetalle.vue";

const mockUseFetch = vi.fn();
const mockEjecutarSP = vi.fn();

vi.mock("@/composables/useFetch", () => ({
  useFetch: (...args) => mockUseFetch(...args),
}));

vi.mock("@/shared/services/apiService", () => ({
  ejecutarSP: (...args) => mockEjecutarSP(...args),
}));

vi.mock("@/stores/filterStore", () => ({
  useFilterStore: () => ({
    filterStringLey: "TipoLiquidacionId=1&GrupoAdicionalId=0&Ley=0&Periodo=01/09/2026",
    periodoString: "Septiembre - 2026",
    periodoDMY: "01/09/2026",
    liqString: "Mensual-0 Septiembre-2026",
    liqCompactString: "202609M0",
    tipoliq: 1,
    nroadi: 0,
    ley: 0,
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

vi.mock("@/shared/components/RepoHeader.vue", () => ({
  default: {
    name: "RepoHeader",
    props: ["title", "subtitle"],
    template: "<div class='repo-header'><h2>{{ title }}</h2><slot /></div>",
  },
}));

const mockItems = [
  {
    LIQUIDACIONID: 67719,
    DOCUMENTO: 12414451,
    APELLIDO: "DIAZ",
    NOMBRE: "PEDRO PABLO",
    REPARTICIONID: 400,
    ORDEN: 261,
    AFILIADO: 168518,
    CUIL: 20124144516,
    CBU: "2850600140081000535857",
    HABERES: 1178200.07,
    RETENCIONES: 96075.88,
    NETO: 1082124.19,
    UNIORG: 2,
    BLOQ: 0,
    ESLEY: 0,
    PERIODO: "2026-09-01T03:00:00.000Z",
    FECHADEV: "2026-09-01T03:00:00.000Z",
    GRUPOADICIONALID: 0,
  },
  {
    LIQUIDACIONID: 67720,
    DOCUMENTO: 16541253,
    APELLIDO: "PORCEL",
    NOMBRE: "LILIANA",
    REPARTICIONID: 400,
    ORDEN: 14,
    AFILIADO: 194042,
    CUIL: 27165412538,
    CBU: "2850600140081000537211",
    HABERES: 1362725.93,
    RETENCIONES: 361636.58,
    NETO: 1001089.35,
    UNIORG: 1,
    BLOQ: 1,
    ESLEY: 1,
    PERIODO: "2026-09-01T03:00:00.000Z",
    FECHADEV: "2026-09-01T03:00:00.000Z",
    GRUPOADICIONALID: 0,
  },
];

describe("ResumenAcredDetalle - Bloqueo de Cuenta Banco", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof window !== "undefined" && window.localStorage?.clear) {
      window.localStorage.clear();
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

  it("renderiza la tabla con los registros de detalleAcred y el buscador de cargo", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    expect(wrapper.text()).toContain("Detalle Acreditaciones");
    expect(wrapper.text()).toContain("Buscar cargo");
    expect(wrapper.find("input").exists()).toBe(true);
  });

  it("permite abrir el diálogo de confirmación individual y ejecutar sp/fn_bloquearCtaBco", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    // Invocar acción individual de la fila 1 (Orden 261, Activo BLOQ: 0 -> bloquear)
    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    expect(wrapper.vm.mostrarDialogoBloqueo).toBe(true);
    expect(wrapper.vm.esDesbloqueo).toBe(false);
    expect(wrapper.vm.itemsABloquear).toHaveLength(1);
    expect(wrapper.vm.itemsABloquear[0].ORDEN).toBe(261);

    // Confirmar bloqueo
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledWith(
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 261,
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

  it("detecta un registro bloqueado (BLOQ: 1) y ejecuta sp/fn_desbloquearCtaBco", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    // Fila 2 tiene BLOQ: 1 -> abre automáticamente en modo desbloquear
    wrapper.vm.abrirConfirmacionIndividual(mockItems[1]);
    expect(wrapper.vm.esDesbloqueo).toBe(true);
    expect(wrapper.vm.spActual).toBe("sp/fn_desbloquearCtaBco");

    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledWith(
      "sp/fn_desbloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 14,
        vESLEY: 1,
      })
    );
    expect(wrapper.vm.mostrarAlert).toBe(true);
    expect(wrapper.vm.alertTipo).toBe("success");
  });

  it("al desbloquear en lote solo procesa los registros bloqueados seleccionados", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    // Seleccionar ambos (1 activo + 1 bloqueado)
    wrapper.vm.seleccionados = [...mockItems];
    expect(wrapper.vm.seleccionadosBloqueados).toHaveLength(1);

    wrapper.vm.abrirConfirmacionMultiple("desbloquear");
    expect(wrapper.vm.esDesbloqueo).toBe(true);
    expect(wrapper.vm.itemsABloquear).toHaveLength(1);
    expect(wrapper.vm.itemsABloquear[0].ORDEN).toBe(14);

    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledTimes(1);
    expect(mockEjecutarSP).toHaveBeenCalledWith(
      "sp/fn_desbloquearCtaBco",
      expect.objectContaining({
        vORDEN: 14,
      })
    );
  });

  it("envía vPERIODO y vVTO en formato ISO aunque view/detalleAcred no traiga PERIODO ni FECHADEV", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    // Registro con el esquema reducido de la nueva consulta SQL (sin PERIODO ni FECHADEV)
    const itemNuevaConsulta = {
      Orden: 505,
      CUIL: "20301234568",
      Apellido: "GOMEZ",
      Nombre: "CARLOS",
      Haberes: 500000,
      Retenciones: 50000,
      Neto: 450000,
      CBU: "2850600140081000535857",
      Entidad: "BANCO MACRO",
      UniOrg: 1,
      Bloq: 1,
    };

    wrapper.vm.abrirConfirmacionIndividual(itemNuevaConsulta, "desbloquear");
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledWith(
      "sp/fn_desbloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 505,
        vTIPOLIQ: 1,
        vNROADI: 0,
        vPERIODO: "2026-09-01T03:00:00.000Z",
        vVTO: "2026-09-01T03:00:00.000Z",
        vESLEY: 0,
      })
    );
  });

  it("permite seleccionar múltiples liquidaciones y bloquearlas para Ley (vESLEY: 1)", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    // Seleccionar los 2 ítems
    wrapper.vm.seleccionados = [...mockItems];
    wrapper.vm.abrirConfirmacionMultiple("bloquear");

    expect(wrapper.vm.mostrarDialogoBloqueo).toBe(true);
    expect(wrapper.vm.itemsABloquear).toHaveLength(2);

    // Forzar modo bloqueo para Ley Especial (vESLEY = 1)
    wrapper.vm.modoBloqueoEsLey = 1;

    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(mockEjecutarSP).toHaveBeenCalledTimes(2);

    // Primer llamado con vESLEY = 1
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      1,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 261,
        vESLEY: 1,
      })
    );

    // Segundo llamado con vESLEY = 1
    expect(mockEjecutarSP).toHaveBeenNthCalledWith(
      2,
      "sp/fn_bloquearCtaBco",
      expect.objectContaining({
        vIDREP: 400,
        vORDEN: 14,
        vESLEY: 1,
      })
    );

    // Se limpia la selección tras el éxito
    expect(wrapper.vm.seleccionados).toHaveLength(0);
  });

  it("filtra registros según filtroEstado (activos, bloqueados, todos)", async () => {
    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    expect(wrapper.vm.itemsFiltrados).toHaveLength(2);

    wrapper.vm.filtroEstado = "activos";
    expect(wrapper.vm.itemsFiltrados).toHaveLength(1);
    expect(wrapper.vm.itemsFiltrados[0].ORDEN).toBe(261);

    wrapper.vm.filtroEstado = "bloqueados";
    expect(wrapper.vm.itemsFiltrados).toHaveLength(1);
    expect(wrapper.vm.itemsFiltrados[0].ORDEN).toBe(14);
  });

  it("maneja errores de salida del backend al ejecutar sp/fn_bloquearCtaBco", async () => {
    mockEjecutarSP.mockResolvedValueOnce({
      operacionOk: true,
      valorError: 1,
      errorMsg: "Cuenta ya bloqueada o error en base de datos",
      out: { vError: 1, vErrorMsg: "Cuenta ya bloqueada o error en base de datos" },
    });

    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    wrapper.vm.abrirConfirmacionIndividual(mockItems[0]);
    await wrapper.vm.ejecutarBloqueoCtaBco();
    await flushPromises();

    expect(wrapper.vm.mostrarAlert).toBe(true);
    expect(wrapper.vm.alertTipo).toBe("error");
    expect(wrapper.vm.alertMensaje).toContain("Cuenta ya bloqueada");
  });

  it("reconoce valores textuales de BLOQ, aplica fila-bloqueada, distingue Rep 400/401 y emite resumen-actualizado", async () => {
    mockUseFetch.mockReturnValueOnce({
      data: ref([
        {
          LIQUIDACIONID: 70001,
          REPARTICIONID: 400,
          ORDEN: 55,
          APELLIDO: "PEREZ",
          NOMBRE: "ANA",
          NETO: 100000,
          BLOQ: "SIN BLOQUEO",
        },
        {
          LIQUIDACIONID: 70002,
          REPARTICIONID: 401,
          ORDEN: 55,
          APELLIDO: "LOPEZ",
          NOMBRE: "LUIS",
          NETO: 250000,
          BLOQ: "BLOQUEADO",
        },
      ]),
      error: ref(null),
      isPending: ref(false),
    });

    const wrapper = mount(ResumenAcredDetalle);
    await flushPromises();

    expect(wrapper.vm.resumenDatos).toEqual({
      total: 2,
      activos: 1,
      bloqueados: 1,
      netoTotal: 350000,
      netoActivos: 100000,
      netoBloqueados: 250000,
    });

    expect(wrapper.vm.getRowProps({ item: { BLOQ: "BLOQUEADO" } })).toEqual({
      class: "fila-bloqueada",
    });
    expect(wrapper.vm.getRowProps({ item: { BLOQ: "SIN BLOQUEO" } })).toEqual({});

    wrapper.vm.filtroEstado = "bloqueados";
    expect(wrapper.vm.itemsFiltrados).toHaveLength(1);
    expect(wrapper.vm.itemsFiltrados[0].REPARTICIONID).toBe(401);

    const emisiones = wrapper.emitted("resumen-actualizado");
    expect(emisiones).toBeTruthy();
    expect(emisiones.at(-1)[0]).toMatchObject({
      total: 2,
      activos: 1,
      bloqueados: 1,
    });
  });
});
