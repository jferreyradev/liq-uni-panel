<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { getVto, getFechaToAPIFromMMYYYY, getVtoActual } from "@/utils/formatos";
import { rules } from "@/utils/reglasValidacion";
import { reparticiones as reparticionesCatalogo } from "@/utils/tipos";
import { leerDatos, ejecutarSP_SinEspera } from "@/shared/services/apiService";
import { useFilterStore } from "@/stores/filterStore";
import { useTenantStore } from "@/stores/tenantStore";
import { resolveTenantFromConfig } from "@/config/tenants";
import { ConfirmacionDialog } from "@/shared/components";

/**
 * Endpoint del Stored Procedure de Cambio / Apertura de Período en `node-apiliq`.
 * Centralizado aquí para ajustarlo en una sola línea si difiere el alias en el servidor.
 */
const SP_CAMBIO_PERIODO = "sp/cambioPeriodo";

const props = defineProps({
  procesosEnCurso: {
    type: Number,
    default: 0,
  },
  procesosEnCursoDetalle: {
    type: Array,
    default: () => [],
  },
  resumenSalidas: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["proceso-iniciado", "ir-a-monitor"]);

const filterStore = useFilterStore();
const tenantStore = useTenantStore();
const repId = computed(() => Number(filterStore.serverIdRep || filterStore.serverConfig?.IDREP) || 0);

const opcionesReparticion = computed(() => {
  const tenant = resolveTenantFromConfig(filterStore.serverConfig) || tenantStore.activeTenant;
  const ids = [];
  if (Array.isArray(tenant?.idreps)) {
    for (const id of tenant.idreps) {
      const n = Number(id);
      if (n > 0 && !ids.includes(n)) ids.push(n);
    }
  }
  if (repId.value > 0 && !ids.includes(repId.value)) {
    ids.unshift(repId.value);
  }
  const items = [{ name: "Todas las reparticiones (Todo el municipio)", value: 0 }];
  for (const id of ids) {
    const cat = reparticionesCatalogo.find((r) => Number(r.value) === id);
    const desc =
      cat?.name ||
      (id === repId.value && filterStore.serverDescripcion) ||
      `Repartición #${id}`;
    items.push({ name: `${id} — ${desc}`, value: id });
  }
  return items;
});

const repSeleccionada = ref(0);

watch(opcionesReparticion, (opts) => {
  if (!opts.some((o) => Number(o.value) === Number(repSeleccionada.value))) {
    repSeleccionada.value = 0;
  }
});

const repNombre = computed(() => {
  const found = opcionesReparticion.value.find(
    (o) => Number(o.value) === Number(repSeleccionada.value)
  );
  if (found) return found.name;
  return Number(repSeleccionada.value) > 0
    ? `Repartición #${repSeleccionada.value}`
    : "General (Todas las reparticiones)";
});

const form = ref(null);
const formValido = ref(false);
const isLoading = ref(false);
const isRunning = ref(false);

const periodoActivo = ref("");
const nuevoPeriodo = ref("");

const mostrarConfirmacion = ref(false);
const alertMensaje = ref("");
const alertTipo = ref("success");
const mostrarAlert = ref(false);

function calcularMesSiguiente(mmyyyy) {
  const match = /^(\d{2})\/(\d{4})$/.exec(String(mmyyyy || "").trim());
  if (!match) return getVtoActual();
  let mes = Number(match[1]) + 1;
  let anio = Number(match[2]);
  if (mes > 12) {
    mes = 1;
    anio += 1;
  }
  return `${String(mes).padStart(2, "0")}/${anio}`;
}

const salidasPendientes = computed(() =>
  (props.resumenSalidas || []).filter((s) => !s.disponible)
);

async function cargarPeriodoActivo({ sincronizarContexto = false } = {}) {
  isLoading.value = true;
  try {
    const { datos, operacionOk } = await leerDatos("view/periodo", {
      query: { Activo: 1 },
    });
    if (operacionOk && Array.isArray(datos) && datos.length > 0 && datos[0]?.PERIODO) {
      periodoActivo.value = getVto(datos[0].PERIODO) || getVtoActual();
      if (sincronizarContexto && periodoActivo.value) {
        filterStore.setPeriodoFromMMYYYY(periodoActivo.value);
      }
    } else {
      periodoActivo.value = getVtoActual();
    }
  } catch {
    periodoActivo.value = getVtoActual();
  } finally {
    nuevoPeriodo.value = calcularMesSiguiente(periodoActivo.value);
    isLoading.value = false;
  }
}

onMounted(() => {
  cargarPeriodoActivo();
});

async function solicitarConfirmacion() {
  if (form.value) {
    const { valid } = await form.value.validate();
    if (!valid) return;
  }

  const fechaNueva = getFechaToAPIFromMMYYYY(nuevoPeriodo.value);
  if (!fechaNueva) {
    alertTipo.value = "error";
    alertMensaje.value = "El nuevo período ingresado no es válido (formato esperado: MM/AAAA).";
    mostrarAlert.value = true;
    return;
  }

  if (nuevoPeriodo.value.trim() === periodoActivo.value.trim()) {
    alertTipo.value = "warning";
    alertMensaje.value = `El período ${nuevoPeriodo.value} ya se encuentra activo en Oracle.`;
    mostrarAlert.value = true;
    return;
  }

  mostrarConfirmacion.value = true;
}

async function ejecutarCambioPeriodo() {
  mostrarConfirmacion.value = false;
  isRunning.value = true;
  mostrarAlert.value = false;

  const fechaPeriodo = getFechaToAPIFromMMYYYY(nuevoPeriodo.value);
  if (!fechaPeriodo) {
    alertTipo.value = "error";
    alertMensaje.value = "El formato del nuevo período no es válido. Debe ser MM/AAAA.";
    mostrarAlert.value = true;
    isRunning.value = false;
    return;
  }

  const repActual = Number(repSeleccionada.value) || 0;
  const payload = {
    Periodo: fechaPeriodo,
    GrupoRep: repActual === 0 ? 1 : 0,
    Rep: repActual,
  };

  const periodoSolicitado = nuevoPeriodo.value.trim();

  try {
    const { salida, errmsg, estado } = await ejecutarSP_SinEspera(SP_CAMBIO_PERIODO, payload);
    if (salida === 0) {
      // Actualizar de inmediato el período en el contexto global de la app (filterStore)
      filterStore.setPeriodoFromMMYYYY(periodoSolicitado);
      periodoActivo.value = periodoSolicitado;
      nuevoPeriodo.value = calcularMesSiguiente(periodoSolicitado);

      alertTipo.value = "success";
      alertMensaje.value = `Cambio de período iniciado hacia ${periodoSolicitado}. El período activo de la aplicación se actualizó a ${periodoSolicitado}.`;
      emit("proceso-iniciado", {
        tipo: "cambio_periodo",
        payload,
        nuevoPeriodo: periodoSolicitado,
      });
    } else if (estado === 404) {
      alertTipo.value = "warning";
      alertMensaje.value = `El endpoint ${SP_CAMBIO_PERIODO} aún no está expuesto en el servidor backend. Verificá el nombre del SP en node-apiliq.`;
    } else {
      alertTipo.value = "error";
      alertMensaje.value =
        errmsg || `No se pudo iniciar el cambio de período en el servidor (${SP_CAMBIO_PERIODO}).`;
    }
  } catch (err) {
    alertTipo.value = "error";
    alertMensaje.value = err?.message || "Error al solicitar el cambio de período.";
  } finally {
    isRunning.value = false;
    mostrarAlert.value = true;
  }
}

defineExpose({
  periodoActivo,
  nuevoPeriodo,
  repSeleccionada,
  opcionesReparticion,
  cargarPeriodoActivo,
  ejecutarCambioPeriodo,
});
</script>

<template>
  <v-card class="elevation-1 border" rounded="lg">
    <v-card-title class="d-flex align-center py-3 px-4 bg-grey-lighten-4 border-b">
      <v-avatar color="indigo" size="32" class="me-2 text-white">
        <v-icon icon="mdi-calendar-sync" size="small"></v-icon>
      </v-avatar>
      <div>
        <div class="text-subtitle-1 font-weight-bold">Cambio / Apertura de Período</div>
        <div class="text-caption text-medium-emphasis">
          Paso inicial del ciclo: cierra el período saliente y habilita el nuevo período activo en Oracle (<code>view/periodo?Activo=1</code>).
        </div>
      </div>
    </v-card-title>

    <v-card-text class="pa-4">
      <v-alert
        v-model="mostrarAlert"
        :type="alertTipo"
        variant="tonal"
        density="comfortable"
        closable
        class="mb-4"
      >
        {{ alertMensaje }}
      </v-alert>

      <!-- Precondiciones del período saliente -->
      <v-alert
        v-if="procesosEnCurso > 0"
        type="warning"
        variant="tonal"
        density="compact"
        icon="mdi-alert-outline"
        class="mb-3 text-caption"
      >
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <div>
            <strong>Aviso del Monitor:</strong> Se detectaron {{ procesosEnCurso }} proceso(s) recientes sin finalizar en <code>view/logProcesos</code>.
            Verificá en el Monitor que no sigan activos antes de cambiar de período (si quedaron colgados podés continuar igual):
            <ul v-if="procesosEnCursoDetalle.length > 0" class="ps-4 mb-0 mt-1">
              <li v-for="p in procesosEnCursoDetalle" :key="`${p.id}-${p.procedimiento}`">
                <strong>#{{ p.id || "—" }}</strong> · <code>{{ p.procedimiento }}</code>
                <span v-if="p.inicio"> (inicio: {{ p.inicio }})</span>
              </li>
            </ul>
          </div>
          <v-btn
            size="x-small"
            color="warning"
            variant="flat"
            prepend-icon="mdi-history"
            @click="emit('ir-a-monitor')"
          >
            Ver en Monitor
          </v-btn>
        </div>
      </v-alert>

      <v-alert
        v-else-if="salidasPendientes.length > 0"
        type="warning"
        variant="tonal"
        density="compact"
        icon="mdi-alert-outline"
        class="mb-3 text-caption"
      >
        <strong>Verificación del período saliente ({{ periodoActivo || "—" }}):</strong>
        Aún figuran pendientes {{ salidasPendientes.length }} salida(s) ({{ salidasPendientes.map((s) => s.titulo).join(", ") }}).
        Verificá que el mes anterior esté cerrado antes de avanzar.
      </v-alert>

      <v-form ref="form" v-model="formValido" @submit.prevent="solicitarConfirmacion">
        <v-row align="center">
          <v-col cols="12" sm="6" md="3">
            <div class="border rounded px-3 py-2 bg-indigo-lighten-5 h-100 d-flex flex-column justify-center">
              <div class="text-caption text-medium-emphasis">Período Activo Actual</div>
              <div class="text-subtitle-1 font-weight-bold text-indigo d-flex align-center">
                <v-icon icon="mdi-calendar-check" size="small" class="me-1"></v-icon>
                <span v-if="isLoading">Consultando...</span>
                <span v-else>{{ periodoActivo || "No detectado" }}</span>
              </div>
            </div>
          </v-col>

          <v-col cols="12" sm="6" md="3">
            <v-text-field
              v-model="nuevoPeriodo"
              label="Nuevo Período a Abrir (MM/AAAA)"
              placeholder="MM/AAAA"
              variant="outlined"
              density="compact"
              hide-details="auto"
              prepend-inner-icon="mdi-calendar-arrow-right"
              :rules="[
                (v) => !!v || 'Período requerido',
                ...rules.mmyyyy,
                (val) => rules.longitudEntre(val, 6, 7),
              ]"
            ></v-text-field>
          </v-col>

          <v-col cols="12" sm="12" md="6">
            <div class="d-flex align-center ga-2">
              <v-select
                v-model="repSeleccionada"
                label="Repartición"
                :items="opcionesReparticion"
                item-title="name"
                item-value="value"
                prepend-inner-icon="mdi-domain"
                variant="outlined"
                density="compact"
                hide-details
              ></v-select>
              <v-chip color="primary" variant="tonal" size="small" class="font-weight-medium flex-shrink-0">
                Rep: {{ Number(repSeleccionada) || 0 }}
              </v-chip>
            </div>
          </v-col>
        </v-row>

        <v-divider class="my-4"></v-divider>

        <div class="d-flex justify-space-between align-center flex-wrap ga-2">
          <div class="text-caption text-medium-emphasis">
            <v-icon icon="mdi-information-outline" size="small" class="me-1"></v-icon>
            Invoca <code>{{ SP_CAMBIO_PERIODO }}</code> y luego refresca el período activo del panel.
          </div>

          <div class="d-flex align-center ga-2">
            <v-btn
              variant="outlined"
              color="primary"
              prepend-icon="mdi-refresh"
              :loading="isLoading"
              @click="cargarPeriodoActivo({ sincronizarContexto: true })"
            >
              Releer Período
            </v-btn>

            <v-btn
              color="indigo"
              prepend-icon="mdi-calendar-sync"
              :loading="isRunning"
              :disabled="isRunning || isLoading"
              @click="solicitarConfirmacion"
            >
              Ejecutar Cambio de Período
            </v-btn>
          </div>
        </div>
      </v-form>
    </v-card-text>

    <v-dialog v-model="mostrarConfirmacion" max-width="520px">
      <ConfirmacionDialog
        titulo="Confirmar Cambio de Período"
        :mensaje="`¿Está seguro de cerrar el período ${periodoActivo || 'actual'} y habilitar el nuevo período ${nuevoPeriodo} para ${repNombre}? Esta operación impacta todo el ciclo de liquidación.`"
        :cerrar="() => (mostrarConfirmacion = false)"
        :aceptar="ejecutarCambioPeriodo"
      />
    </v-dialog>
  </v-card>
</template>
