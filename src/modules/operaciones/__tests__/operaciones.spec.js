// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { setActivePinia, createPinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import { useFilterStore } from "@/stores/filterStore";
import { registrarBloqueoLocal, limpiarBloqueosLocales } from "@/modules/acreditaciones/utils/estadoBloqueo";
import OperacionesView from "../views/OperacionesView.vue";
import OperacionTransformacion from "../components/OperacionTransformacion.vue";
import OperacionLiquidacion from "../components/OperacionLiquidacion.vue";
import OperacionBoletas from "../components/OperacionBoletas.vue";
import OperacionAcreditaciones from "../components/OperacionAcreditaciones.vue";
import OperacionIPSST from "../components/OperacionIPSST.vue";
import MonitorProcesos from "../components/MonitorProcesos.vue";
import { operacionesRoutes } from "../routes";

const mockLeerDatos = vi.fn();
const mockEjecutarSP_SinEspera = vi.fn();

vi.mock("@/shared/services/apiService", () => ({
  leerDatos: (...args) => mockLeerDatos(...args),
  ejecutarSP_SinEspera: (...args) => mockEjecutarSP_SinEspera(...args),
  ejecutarSP: vi.fn(async () => ({ operacionOk: true, salida: 0 })),
}));

describe("Módulo de Operaciones", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    if (typeof window !== "undefined" && window.localStorage?.clear) {
      window.localStorage.clear();
    }

    mockLeerDatos.mockImplementation(async (url) => {
      if (url.includes("view/periodo")) {
        return {
          operacionOk: true,
          datos: [{ PERIODO: "2025-04-01" }],
        };
      }
      if (url.includes("view/logProcesos")) {
        return {
          operacionOk: true,
          datos: [
            {
              ID: 101,
              ESTADO: "TERMINADO",
              PROCEDIMIENTO: "sp/transform",
              INICIO: "10:00",
              FIN: "10:02",
              PARAMETROS: "Periodo: 04/2025",
              TIPO: 1,
            },
          ],
        };
      }
      if (url.includes("view/personaLista")) {
        return {
          operacionOk: true,
          datos: [
            {
              PERSONAID: 99,
              DOCUMENTO: "20123456",
              APELLIDOYNOMBRE: "PEREZ, JUAN",
            },
          ],
        };
      }
      return { operacionOk: true, datos: [] };
    });

    mockEjecutarSP_SinEspera.mockResolvedValue({ salida: 0 });
  });

  describe("Rutas del Módulo", () => {
    it("define la ruta /operaciones", () => {
      const rutaOperaciones = operacionesRoutes.find((r) => r.path === "/operaciones");
      expect(rutaOperaciones).toBeDefined();
      expect(rutaOperaciones.name).toBe("operaciones");
    });
  });

  describe("OperacionTransformacion", () => {
    it("inicializa con el período activo e invoca sp/transform al confirmar", async () => {
      const wrapper = mount(OperacionTransformacion);
      await flushPromises();

      expect(wrapper.text()).toContain("Transformación de Novedades");

      // Forzar validación exitosa y ejecutar
      await wrapper.vm.ejecutarTransformacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/transform",
        expect.objectContaining({
          GrupoRep: 1,
          TipoLiq: 1,
        })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });

    it("envía GrupoRep: 1 aun cuando filterStore tiene serverIdRep configurado", async () => {
      const store = useFilterStore();
      store.serverConfig = { IDREP: 400, DESCRIPCION: "Municipalidad de Concepción" };

      const wrapper = mount(OperacionTransformacion);
      await flushPromises();

      await wrapper.vm.ejecutarTransformacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/transform",
        expect.objectContaining({
          GrupoRep: 1,
          TipoLiq: 1,
          GrupoAdicional: 0,
        })
      );
      // Aseguramos que no envía 'Rep' o 'GrupoRep: 0'
      const ultimoPayload = mockEjecutarSP_SinEspera.mock.calls.at(-1)[1];
      expect(ultimoPayload.GrupoRep).toBe(1);
      expect(ultimoPayload.Rep).toBeUndefined();
    });
  });

  describe("OperacionLiquidacion", () => {
    it("permite liquidación masiva por repartición", async () => {
      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      expect(wrapper.text()).toContain("Cálculo de Liquidación");
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/liq",
        expect.objectContaining({
          IdPersona: 0,
        })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });

    it("consulta datos del agente por DNI en el modo individual", async () => {
      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Individual", value: 2 };
      wrapper.vm.dni = "20123456";
      await wrapper.vm.consultarPersona();
      await flushPromises();

      expect(mockLeerDatos).toHaveBeenCalledWith(
        "view/personaLista",
        expect.objectContaining({ query: { Documento: "20123456" } })
      );
      expect(wrapper.vm.personaId).toBe(99);
      expect(wrapper.vm.apeynom).toBe("PEREZ, JUAN");

      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/liq",
        expect.objectContaining({
          IdPersona: 99,
          CargoId: 0,
        })
      );
    });

    it("permite liquidar por Cargo específico", async () => {
      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Cargo", value: 3 };
      wrapper.vm.cargoId = 305;
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/liq",
        expect.objectContaining({
          CargoId: 305,
        })
      );
    });

    it("resuelve el ID de cargo real cuando el usuario ingresa un número de Boleta / Orden", async () => {
      mockLeerDatos.mockImplementation(async (url, opts) => {
        if (url.includes("view/periodo")) {
          return { operacionOk: true, datos: [{ PERIODO: "2025-04-01" }] };
        }
        if (url === "view/cargo" && opts?.query?.Orden === 63) {
          return {
            operacionOk: true,
            datos: [{ ID: 52341, ReparticionId: 400, Orden: 63, PERSONAID: 777 }],
          };
        }
        return { operacionOk: false, datos: [] };
      });

      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Cargo", value: 3 };
      wrapper.vm.cargoId = 63; // Boleta 63
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/liq",
        expect.objectContaining({
          CargoId: 52341,
          IdPersona: 777,
        })
      );
    });

    it("permite liquidar múltiples personas seleccionadas en lote", async () => {
      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Persona", value: 2 };
      wrapper.vm.agregarPersonaALista({ PERSONAID: 101, DOCUMENTO: "11111", APELLIDOYNOMBRE: "PEREZ, JUAN" });
      wrapper.vm.agregarPersonaALista({ PERSONAID: 102, DOCUMENTO: "22222", APELLIDOYNOMBRE: "GARCIA, ANA" });

      expect(wrapper.vm.itemsSeleccionados.length).toBe(2);

      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledTimes(2);
      expect(mockEjecutarSP_SinEspera).toHaveBeenNthCalledWith(
        1,
        "sp/liq",
        expect.objectContaining({ IdPersona: 101, CargoId: 0 })
      );
      expect(mockEjecutarSP_SinEspera).toHaveBeenNthCalledWith(
        2,
        "sp/liq",
        expect.objectContaining({ IdPersona: 102, CargoId: 0 })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });

    it("permite liquidar múltiples cargos seleccionados en lote con contexto de login", async () => {
      const { useFilterStore } = await import("@/stores/filterStore");
      const filterStore = useFilterStore();
      filterStore.serverConfig = { IDREP: 400, DESCRIPCION: "MUNICIPALIDAD DE TAFI VIEJO" };

      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Cargo", value: 3 };
      wrapper.vm.agregarCargoALista({ ID: 501, ORDEN: 63, PERSONAID: 101, PERSONAAPELLIDO: "MATIUSSI", PERSONANOMBRE: "ROSINA" });
      wrapper.vm.agregarCargoALista({ ID: 502, ORDEN: 280, PERSONAID: 102, PERSONAAPELLIDO: "QUINTEROS", PERSONANOMBRE: "SERGIO" });

      expect(wrapper.vm.itemsSeleccionados.length).toBe(2);

      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledTimes(2);
      expect(mockEjecutarSP_SinEspera).toHaveBeenNthCalledWith(
        1,
        "sp/liq",
        expect.objectContaining({ Rep: 400, GrupoRep: 0, CargoId: 501, IdPersona: 101 })
      );
      expect(mockEjecutarSP_SinEspera).toHaveBeenNthCalledWith(
        2,
        "sp/liq",
        expect.objectContaining({ Rep: 400, GrupoRep: 0, CargoId: 502, IdPersona: 102 })
      );
    });

    it("reporta error si fallan todas las peticiones en selección múltiple de cargos", async () => {
      mockEjecutarSP_SinEspera.mockResolvedValue({
        salida: 1,
        estado: 500,
        errmsg: "Error al liquidar cargo en Oracle",
      });

      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Cargo", value: 3 };
      wrapper.vm.agregarCargoALista({ ID: 501, ORDEN: 63, PERSONAID: 101, PERSONAAPELLIDO: "MATIUSSI", PERSONANOMBRE: "ROSINA" });
      wrapper.vm.agregarCargoALista({ ID: 502, ORDEN: 280, PERSONAID: 102, PERSONAAPELLIDO: "QUINTEROS", PERSONANOMBRE: "SERGIO" });

      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(wrapper.emitted("proceso-iniciado")).toBeFalsy();
      expect(wrapper.text()).toContain("Error al liquidar cargo en Oracle");
    });

    it("acota la búsqueda de cargos y personas al TipoLiquidacionId activo", async () => {
      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      // Cambiar tipo de liquidación a SAC (value: 2)
      wrapper.vm.tipoLiqSelected = { name: "SAC", value: 2 };
      wrapper.vm.busquedaCargoTexto = "63";
      await wrapper.vm.buscarCargosAvanzada();
      await flushPromises();

      expect(mockLeerDatos).toHaveBeenCalledWith(
        "view/cargo",
        expect.objectContaining({
          query: expect.objectContaining({
            Orden: "63",
            TipoLiquidacionId: 2,
            EstadoCargoId: 1,
          }),
        })
      );

      // Búsqueda de personas acotada a TipoLiquidacionId
      wrapper.vm.busquedaPersonaTexto = "PEREZ";
      await wrapper.vm.buscarPersonasAvanzada();
      await flushPromises();

      expect(mockLeerDatos).toHaveBeenCalledWith(
        "view/cargo",
        expect.objectContaining({
          query: expect.objectContaining({
            TipoLiquidacionId: 2,
            EstadoCargoId: 1,
          }),
        })
      );
    });

    it("ofrece Todas (0), 400 y 401 para Tafí Viejo y envía Rep: 0, GrupoRep: 1 al elegir Todas", async () => {
      const filterStore = useFilterStore();
      filterStore.serverConfig = { IDREP: 400, DESCRIPCION: "MUNICIPALIDAD DE TAFI VIEJO" };

      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      const valoresOpciones = wrapper.vm.opcionesReparticion.map((o) => o.value);
      expect(valoresOpciones).toEqual([0, 400, 401]);
      expect(wrapper.vm.repSeleccionada).toBe(0);

      // Por defecto (Todas) debe enviar Rep: 0 y GrupoRep: 1 (no 400)
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/liq",
        expect.objectContaining({
          Rep: 0,
          GrupoRep: 1,
          IdPersona: 0,
          CargoId: 0,
        })
      );

      // Si elige repartición 400 específicamente -> Rep: 400, GrupoRep: 0
      wrapper.vm.repSeleccionada = 400;
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/liq",
        expect.objectContaining({
          Rep: 400,
          GrupoRep: 0,
        })
      );

      // Si elige repartición 401 específicamente -> Rep: 401, GrupoRep: 0
      wrapper.vm.repSeleccionada = 401;
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/liq",
        expect.objectContaining({
          Rep: 401,
          GrupoRep: 0,
        })
      );
    });

    it("al buscar cargos con Todas (0) no filtra por ReparticionId 400 y respeta Rep 401 al liquidar", async () => {
      const filterStore = useFilterStore();
      filterStore.serverConfig = { IDREP: 400, DESCRIPCION: "MUNICIPALIDAD DE TAFI VIEJO" };

      const wrapper = mount(OperacionLiquidacion);
      await flushPromises();

      wrapper.vm.formaLiquidarSelected = { name: "Por Cargo", value: 3 };
      wrapper.vm.busquedaCargoTexto = "75";
      await wrapper.vm.buscarCargosAvanzada();
      await flushPromises();

      const ultimaConsulta = mockLeerDatos.mock.calls.findLast(([url]) => url === "view/cargo");
      expect(ultimaConsulta[1].query.ReparticionId).toBeUndefined();

      wrapper.vm.agregarCargoALista({
        ID: 601,
        ORDEN: 75,
        PERSONAID: 201,
        REPARTICIONID: 401,
        PERSONAAPELLIDO: "LOPEZ",
        PERSONANOMBRE: "MARIA",
      });
      await wrapper.vm.ejecutarLiquidacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenLastCalledWith(
        "sp/liq",
        expect.objectContaining({
          Rep: 401,
          GrupoRep: 0,
          CargoId: 601,
          IdPersona: 201,
        })
      );
    });
  });

  describe("OperacionBoletas", () => {
    it("invoca sp/generaResumenLiq con IdLiq='0', Periodo DD/MM/YYYY y GrupoRep/Rep='0' y sincroniza filterStore", async () => {
      const filterStore = useFilterStore();
      filterStore.serverConfig = { IDREP: 470, DESCRIPCION: "Municipalidad de Concepción" };

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/boletas", component: { template: "<div>Boletas</div>" } }],
      });

      const wrapper = mount(OperacionBoletas, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Publicación y Generación de Boletas");
      await wrapper.vm.ejecutarPublicacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/generaResumenLiq",
        expect.objectContaining({
          IdLiq: "0",
          Periodo: expect.stringMatching(/^01\/\d{2}\/\d{4}$/),
          TipoLiquidacionId: "1",
          GrupoAdicionalId: "0",
          GrupoRep: "0",
          Rep: "0",
        })
      );
      const ultimoPayload = mockEjecutarSP_SinEspera.mock.calls.at(-1)[1];
      expect(ultimoPayload).not.toHaveProperty("Idliq");
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
      expect(filterStore.tipoliq).toBe(1);
      expect(filterStore.nroadi).toBe(0);
    });

    it("muestra el mensaje de error real del servidor si sp/generaResumenLiq falla", async () => {
      mockEjecutarSP_SinEspera.mockResolvedValueOnce({
        salida: 1,
        estado: 500,
        errmsg: "ORA-20001: Error en generaResumenLiq",
      });

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/boletas", component: { template: "<div>Boletas</div>" } }],
      });

      const wrapper = mount(OperacionBoletas, {
        global: { plugins: [router] },
      });
      await flushPromises();

      await wrapper.vm.ejecutarPublicacion();
      await flushPromises();

      expect(wrapper.emitted("proceso-iniciado")).toBeFalsy();
      expect(wrapper.text()).toContain("ORA-20001: Error en generaResumenLiq");
    });
  });

  describe("OperacionAcreditaciones", () => {
    function mockCuentasValidadas({ cbu = "2850600140081000535857", neto = 150000 } = {}) {
      mockLeerDatos.mockImplementation(async (url) => {
        if (url.includes("view/periodo")) {
          return { operacionOk: true, datos: [{ PERIODO: "2025-04-01" }] };
        }
        if (url.startsWith("view/liq")) {
          return {
            operacionOk: true,
            datos: [
              {
                PERSONAID: 99,
                DOCUMENTO: "20123456",
                APELLIDO: "PEREZ",
                NOMBRE: "JUAN",
                REPARTICIONID: 400,
                ORDEN: 10,
                NETO: neto,
              },
            ],
          };
        }
        if (url === "persona") {
          return {
            operacionOk: true,
            datos: [{ ID: 99, DOCUMENTO: "20123456", CBU: cbu }],
          };
        }
        return { operacionOk: true, datos: [] };
      });
    }

    it("bloquea la generación de acreditaciones si las cuentas no están validadas o hay CBU inválido", async () => {
      mockCuentasValidadas({ cbu: "" });

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      const wrapper = mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Acreditación bloqueada — cuentas sin validar");
      expect(wrapper.vm.puedeGenerarAcreditacion).toBe(false);

      await wrapper.vm.ejecutarAcreditacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).not.toHaveBeenCalled();
    });

    it("invoca sp/generaArchivoAcred con [vPERIODO, vIDTIPOLIQ, vIDGRUPOADI, vLEY] cuando las cuentas están validadas", async () => {
      mockCuentasValidadas();

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      const wrapper = mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Generación de Archivo de Acreditaciones");
      expect(wrapper.text()).toContain("Cuentas bancarias y netos validados");
      expect(wrapper.vm.puedeGenerarAcreditacion).toBe(true);

      await wrapper.vm.ejecutarAcreditacion();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/generaArchivoAcred",
        expect.objectContaining({
          vPERIODO: expect.any(String),
          vIDTIPOLIQ: 1,
          vIDGRUPOADI: 0,
          vLEY: 0,
        })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });

    it("permite continuar ante NETO < 0 únicamente con consentimiento explícito cuando las cuentas están validadas", async () => {
      mockCuentasValidadas({ neto: -4500 });

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      const wrapper = mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("advertencia de NETO < 0");
      expect(wrapper.vm.puedeGenerarAcreditacion).toBe(false);

      // Sin consentimiento bloquea la ejecución
      await wrapper.vm.ejecutarAcreditacion();
      await flushPromises();
      expect(mockEjecutarSP_SinEspera).not.toHaveBeenCalled();

      // Con consentimiento explícito permite generar y deja constancia en el mensaje de confirmación
      wrapper.vm.consienteNetosNegativos = true;
      await flushPromises();
      expect(wrapper.vm.puedeGenerarAcreditacion).toBe(true);
      expect(wrapper.vm.mensajeConfirmacionAcreditacion).toContain("Consentimiento registrado");
      expect(wrapper.vm.mensajeConfirmacionAcreditacion).toContain("NETO < 0");

      await wrapper.vm.ejecutarAcreditacion();
      await flushPromises();
      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/generaArchivoAcred",
        expect.objectContaining({ vIDTIPOLIQ: 1, vLEY: 0 })
      );
    });

    it("incluye el panel de Bloqueo de Liquidaciones y sincroniza los filtros con filterStore", async () => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      const wrapper = mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Bloqueo de Liquidaciones para Acreditación Bancaria");

      const store = useFilterStore();
      expect(store.month).toBe("04");
      expect(store.year).toBe(2025);
      expect(store.tipoliq).toBe(1);
      expect(store.nroadi).toBe(0);
    });

    it("respeta filterStore.tipoliq (ej. SAC=2) al montar sin sobrescribirlo a Mensual", async () => {
      const store = useFilterStore();
      store.tipoliq = 2;
      store.nroadi = 1;

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(store.tipoliq).toBe(2);
      expect(store.nroadi).toBe(1);
    });

    it("advierte antes de generar acreditación sobre cargos bloqueados y tildados sin confirmar según la modalidad Ley", async () => {
      const ctx = { periodoDMY: "01/04/2025", tipoliq: 1, nroadi: 0 };
      limpiarBloqueosLocales(ctx);
      registrarBloqueoLocal(
        ctx,
        { REPARTICIONID: 400, ORDEN: 914, APELLIDO: "MOLINA", NOMBRE: "M. AGUSTINA" },
        0
      );
      registrarBloqueoLocal(
        ctx,
        { REPARTICIONID: 401, ORDEN: 120, APELLIDO: "GARCIA", NOMBRE: "CARLOS" },
        1
      );

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/acredit", component: { template: "<div>Acreditaciones</div>" } }],
      });

      const wrapper = mount(OperacionAcreditaciones, {
        global: { plugins: [router] },
      });
      await flushPromises();

      // Simular también un cargo tildado pendiente de confirmar en la tabla hija
      const bloqueosComp = wrapper.findComponent({ name: "BloqueoLiquidaciones" });
      if (bloqueosComp.exists()) {
        bloqueosComp.vm.seleccionados = [{ LIQUIDACIONID: 68121, ORDEN: 924, APELLIDO: "GONZALEZ" }];
      }
      await flushPromises();

      // Modalidad Efectivo (esLey = 0) -> solo excluye #914 MOLINA
      expect(wrapper.vm.bloqueadosModalidadActual).toHaveLength(1);
      expect(wrapper.vm.bloqueadosModalidadActual[0].orden).toBe(914);
      expect(wrapper.text()).toContain("Pendiente de confirmar bloqueo");
      expect(wrapper.text()).toContain("Se excluirán 1 cargo(s) bloqueado(s)");
      expect(wrapper.text()).toContain("Rep 400 · #914 MOLINA M. AGUSTINA");
      expect(wrapper.vm.mensajeConfirmacionAcreditacion).toContain("#914 MOLINA");
      expect(wrapper.vm.mensajeConfirmacionAcreditacion).toContain("1 cargo(s) tildado(s)");

      // Cambiar a Ley Especial (esLey = 1) -> excluye #120 GARCIA
      wrapper.vm.esLey = 1;
      await flushPromises();
      expect(wrapper.vm.bloqueadosModalidadActual).toHaveLength(1);
      expect(wrapper.vm.bloqueadosModalidadActual[0].orden).toBe(120);
      expect(wrapper.vm.mensajeConfirmacionAcreditacion).toContain("#120 GARCIA");

      limpiarBloqueosLocales(ctx);
    });
  });

  describe("OperacionIPSST", () => {
    it("bloquea la generación si no existe DDJJ previa para el período", async () => {
      mockLeerDatos.mockImplementation(async (url) => {
        if (url.includes("view/periodo")) {
          return { operacionOk: true, datos: [{ PERIODO: "2025-04-01" }] };
        }
        return { operacionOk: true, datos: [] };
      });

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: "/ipsst", component: { template: "<div>IPSST</div>" } },
          { path: "/prevision", component: { template: "<div>Previsión</div>" } },
        ],
      });

      const wrapper = mount(OperacionIPSST, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Generación de Archivo IPSST (DDJJ)");
      expect(wrapper.text()).toContain("No existe DDJJ previa para el período");

      await wrapper.vm.ejecutarIPSST();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).not.toHaveBeenCalled();
    });

    it("invoca sp/archivoIPSSTddjj con [Periodo] cuando la DDJJ previa existe", async () => {
      mockLeerDatos.mockImplementation(async (url) => {
        if (url.includes("view/periodo")) {
          return { operacionOk: true, datos: [{ PERIODO: "2025-04-01" }] };
        }
        if (url.includes("djPrevResumenDJ")) {
          return { operacionOk: true, datos: [{ TOTAL_BRUTO: 150000 }] };
        }
        return { operacionOk: true, datos: [] };
      });

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/ipsst", component: { template: "<div>IPSST</div>" } }],
      });

      const wrapper = mount(OperacionIPSST, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Generación de Archivo IPSST (DDJJ)");
      expect(wrapper.text()).toContain("DDJJ Previsional verificada");

      await wrapper.vm.ejecutarIPSST();
      await flushPromises();

      expect(mockEjecutarSP_SinEspera).toHaveBeenCalledWith(
        "sp/archivoIPSSTddjj",
        expect.objectContaining({
          Periodo: expect.any(String),
        })
      );
      expect(wrapper.emitted("proceso-iniciado")).toBeTruthy();
    });
  });

  describe("MonitorProcesos", () => {
    it("carga y muestra el log de procesos desde view/logProcesos", async () => {
      const wrapper = mount(MonitorProcesos);
      await flushPromises();

      expect(mockLeerDatos).toHaveBeenCalledWith(expect.stringContaining("view/logProcesos"));
      expect(wrapper.text()).toContain("sp/transform");
      expect(wrapper.text()).toContain("TERMINADO");
    });
  });

  describe("OperacionesView", () => {
    it("renderiza las pestañas operativas y el monitor", async () => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/operaciones", component: OperacionesView }],
      });

      const wrapper = mount(OperacionesView, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain("Módulo de Operaciones");
      expect(wrapper.text()).toContain("0. Proceso General");
      expect(wrapper.text()).toContain("1. Cambio de Período");
      expect(wrapper.text()).toContain("2. Transformación");
      expect(wrapper.text()).toContain("3. Liquidaciones");
      expect(wrapper.text()).toContain("4. Boletas");
      expect(wrapper.text()).toContain("5. Acreditaciones");
      expect(wrapper.text()).toContain("6. IPSST (DDJJ)");
      expect(wrapper.text()).toContain("Monitor");
    });

    it("abre directamente la pestaña de acreditaciones cuando recibe ?tab=acreditaciones", async () => {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: "/operaciones", component: OperacionesView }],
      });
      await router.push("/operaciones?tab=acreditaciones");
      await router.isReady();

      const wrapper = mount(OperacionesView, {
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.vm.activeTab).toBe("acreditaciones");
    });
  });
});
