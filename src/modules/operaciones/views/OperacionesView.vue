<script setup>
import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useTenantStore } from "@/stores/tenantStore";
import { RepoHeader } from "@/shared/components";
import GuiaProcesoLiquidacion from "../components/GuiaProcesoLiquidacion.vue";
import OperacionCambioPeriodo from "../components/OperacionCambioPeriodo.vue";
import OperacionTransformacion from "../components/OperacionTransformacion.vue";
import OperacionLiquidacion from "../components/OperacionLiquidacion.vue";
import OperacionBoletas from "../components/OperacionBoletas.vue";
import OperacionAcreditaciones from "../components/OperacionAcreditaciones.vue";
import OperacionIPSST from "../components/OperacionIPSST.vue";
import PrecondicionBanner from "../components/PrecondicionBanner.vue";
import MonitorProcesos from "../components/MonitorProcesos.vue";
import { useProcesoLiquidacion } from "../composables/useProcesoLiquidacion.js";
import { obtenerPasoPorId } from "../workflow/definicionProcesoLiq.js";

const tenantStore = useTenantStore();
const route = useRoute();
const router = useRouter();
const proceso = useProcesoLiquidacion();

const validTabs = [
  "guia",
  "periodo",
  "transformacion",
  "liquidacion",
  "boletas",
  "acreditaciones",
  "ipsst",
  "monitor",
];

const activeTab = ref(
  validTabs.includes(route?.query?.tab) ? route.query.tab : "guia"
);

watch(
  () => route?.query?.tab,
  (newTab) => {
    if (validTabs.includes(newTab)) {
      activeTab.value = newTab;
    }
  }
);

const monitorRef = ref(null);
const snackbar = ref({
  show: false,
  text: "",
  color: "success",
});

function irATab(tabId) {
  if (validTabs.includes(tabId)) {
    activeTab.value = tabId;
  }
}

function irAPaso(pasoId) {
  const paso = obtenerPasoPorId(pasoId);
  if (!paso?.accion) return;
  if (paso.accion.tab && validTabs.includes(paso.accion.tab)) {
    activeTab.value = paso.accion.tab;
    return;
  }
  if (paso.accion.route) {
    router.push(paso.accion.route);
  }
}

function onProcesoIniciado(evento) {
  snackbar.value = {
    show: true,
    text: `Operación enviada correctamente al servidor (${evento.tipo}).`,
    color: "success",
  };
  if (monitorRef.value?.refrescar) {
    monitorRef.value.refrescar();
  }
  proceso.verificarProceso();
}
</script>

<template>
  <v-container fluid class="pa-4">
    <RepoHeader
      title="Módulo de Operaciones"
      :subtitle="`Gestión ordenada de procesos masivos y ciclo de liquidación — ${tenantStore.tenantName}`"
    />

    <v-card class="mt-4 elevation-1 border" rounded="lg">
      <v-tabs
        v-model="activeTab"
        bg-color="surface"
        color="primary"
        align-tabs="start"
        show-arrows
        class="border-b"
      >
        <v-tab value="guia" prepend-icon="mdi-format-list-numbered">
          0. Proceso General
        </v-tab>
        <v-tab value="periodo" prepend-icon="mdi-calendar-sync">
          1. Cambio de Período
        </v-tab>
        <v-tab value="transformacion" prepend-icon="mdi-swap-horizontal-bold">
          2. Transformación
        </v-tab>
        <v-tab value="liquidacion" prepend-icon="mdi-calculator-variant-outline">
          3. Liquidaciones
        </v-tab>
        <v-tab value="boletas" prepend-icon="mdi-file-document-check-outline">
          4. Boletas
        </v-tab>
        <v-tab value="acreditaciones" prepend-icon="mdi-bank-transfer">
          5. Acreditaciones
        </v-tab>
        <v-tab value="ipsst" prepend-icon="mdi-hospital-box">
          6. IPSST (DDJJ)
        </v-tab>
        <v-tab value="monitor" prepend-icon="mdi-history">
          Monitor
        </v-tab>
      </v-tabs>

      <v-window v-model="activeTab" class="pa-4">
        <v-window-item value="guia">
          <GuiaProcesoLiquidacion
            :pasos="proceso.pasos.value"
            :progreso="proceso.progreso.value"
            :proximo-paso="proceso.proximoPaso.value"
            :resumen-salidas="proceso.resumenSalidas.value"
            :periodo-activo-oracle="proceso.periodoActivoOracle.value"
            :coincide-periodo-activo="proceso.coincidePeriodoActivo.value"
            :evaluando="proceso.evaluando.value"
            :evaluando-validaciones="proceso.evaluandoValidaciones.value"
            :ultima-actualizacion="proceso.ultimaActualizacion.value"
            :error="proceso.error.value"
            @verificar="proceso.verificarProceso()"
            @ejecutar-validaciones="proceso.ejecutarValidacionesDelCiclo()"
            @ir-a-tab="irATab"
          />
        </v-window-item>

        <v-window-item value="periodo">
          <OperacionCambioPeriodo
            :procesos-en-curso="proceso.procesosEnCurso.value"
            :procesos-en-curso-detalle="proceso.procesosEnCursoDetalle.value"
            :resumen-salidas="proceso.resumenSalidas.value"
            @proceso-iniciado="onProcesoIniciado"
            @ir-a-monitor="irATab('monitor')"
          />
        </v-window-item>

        <v-window-item value="transformacion">
          <PrecondicionBanner
            :paso="proceso.obtenerEstadoPaso('transformacion')"
            @ir-a-paso="irAPaso"
          />
          <OperacionTransformacion @proceso-iniciado="onProcesoIniciado" />
        </v-window-item>

        <v-window-item value="liquidacion">
          <PrecondicionBanner
            :paso="proceso.obtenerEstadoPaso('liquidacion')"
            @ir-a-paso="irAPaso"
          />
          <OperacionLiquidacion @proceso-iniciado="onProcesoIniciado" />
        </v-window-item>

        <v-window-item value="boletas">
          <PrecondicionBanner
            :paso="proceso.obtenerEstadoPaso('boletas')"
            @ir-a-paso="irAPaso"
          />
          <OperacionBoletas @proceso-iniciado="onProcesoIniciado" />
        </v-window-item>

        <v-window-item value="acreditaciones">
          <PrecondicionBanner
            :paso="proceso.obtenerEstadoPaso('acreditaciones')"
            @ir-a-paso="irAPaso"
          />
          <OperacionAcreditaciones @proceso-iniciado="onProcesoIniciado" />
        </v-window-item>

        <v-window-item value="ipsst">
          <PrecondicionBanner
            :paso="proceso.obtenerEstadoPaso('ipsst')"
            @ir-a-paso="irAPaso"
          />
          <OperacionIPSST @proceso-iniciado="onProcesoIniciado" />
        </v-window-item>

        <v-window-item value="monitor">
          <MonitorProcesos ref="monitorRef" />
        </v-window-item>
      </v-window>
    </v-card>

    <!-- Monitor colapsable al pie cuando no está en la pestaña de monitor -->
    <v-row v-if="activeTab !== 'monitor'" class="mt-4">
      <v-col cols="12">
        <v-expansion-panels>
          <v-expansion-panel elevation="1" rounded="lg">
            <v-expansion-panel-title class="py-2 text-subtitle-2 font-weight-bold">
              <v-icon icon="mdi-history" color="primary" class="me-2" size="small"></v-icon>
              Ver registro reciente de procesos ejecutados
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <MonitorProcesos ref="monitorRef" />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-col>
    </v-row>

    <!-- Snackbar de notificación rápida -->
    <v-snackbar
      v-model="snackbar.show"
      :color="snackbar.color"
      timeout="4000"
      location="bottom end"
    >
      {{ snackbar.text }}
      <template #actions>
        <v-btn variant="text" @click="snackbar.show = false">Cerrar</v-btn>
      </template>
    </v-snackbar>
  </v-container>
</template>
