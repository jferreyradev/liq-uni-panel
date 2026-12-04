<script setup>
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { LiqInputPanel } from "@/shared/components";
import { useFilterStore } from "@/stores/filterStore";
import { FASES_PROCESO } from "../workflow/definicionProcesoLiq.js";

const props = defineProps({
  pasos: {
    type: Array,
    required: true,
  },
  progreso: {
    type: Object,
    required: true,
  },
  proximoPaso: {
    type: Object,
    default: null,
  },
  resumenSalidas: {
    type: Array,
    default: () => [],
  },
  periodoActivoOracle: {
    type: String,
    default: "",
  },
  coincidePeriodoActivo: {
    type: Boolean,
    default: true,
  },
  evaluando: {
    type: Boolean,
    default: false,
  },
  evaluandoValidaciones: {
    type: Boolean,
    default: false,
  },
  ultimaActualizacion: {
    type: String,
    default: null,
  },
  error: {
    type: String,
    default: null,
  },
});

const emit = defineEmits(["verificar", "ejecutar-validaciones", "ir-a-tab"]);

const router = useRouter();
const filterStore = useFilterStore();

const pasosPorFase = computed(() =>
  FASES_PROCESO.map((fase) => ({
    ...fase,
    pasos: props.pasos.filter((p) => p.fase === fase.id),
  })).filter((g) => g.pasos.length > 0)
);

function metaEstado(estado) {
  switch (estado) {
    case "completado":
      return { color: "success", label: "Completado", icono: "mdi-check-circle" };
    case "en_ejecucion":
      return { color: "info", label: "En ejecución", icono: "mdi-loading mdi-spin" };
    case "con_advertencias":
      return { color: "warning", label: "Con advertencias", icono: "mdi-alert" };
    case "bloqueado":
      return { color: "error", label: "Bloqueado", icono: "mdi-lock" };
    default:
      return { color: "primary", label: "Disponible", icono: "mdi-play-circle-outline" };
  }
}

function ejecutarAccionPaso(paso) {
  if (!paso?.accion) return;
  if (paso.accion.tab) {
    emit("ir-a-tab", paso.accion.tab);
    return;
  }
  if (paso.accion.route) {
    router.push(paso.accion.route);
  }
}

onMounted(() => {
  emit("verificar");
});
</script>

<template>
  <div class="guia-proceso-liq">
    <!-- Panel de Contexto y Control del Ciclo -->
    <v-card class="elevation-1 border mb-4" rounded="lg">
      <v-card-title class="d-flex flex-wrap align-center justify-space-between py-3 px-4 bg-grey-lighten-4 border-b ga-2">
        <div class="d-flex align-center">
          <v-avatar color="primary" size="32" class="me-2 text-white">
            <v-icon icon="mdi-format-list-numbered" size="small"></v-icon>
          </v-avatar>
          <div>
            <div class="text-subtitle-1 font-weight-bold">
              Hoja de Ruta del Proceso General de Liquidación
            </div>
            <div class="text-caption text-medium-emphasis">
              Secuencia ordenada de 11 pasos con verificación en tiempo real de precondiciones, validaciones y salidas.
            </div>
          </div>
        </div>

        <div class="d-flex align-center flex-wrap ga-2">
          <v-chip
            v-if="periodoActivoOracle"
            size="small"
            :color="coincidePeriodoActivo ? 'success' : 'warning'"
            variant="tonal"
            prepend-icon="mdi-calendar-check"
          >
            Activo Oracle: {{ periodoActivoOracle }}
          </v-chip>

          <v-btn
            size="small"
            color="deep-purple"
            variant="tonal"
            prepend-icon="mdi-shield-search"
            :loading="evaluandoValidaciones"
            :disabled="evaluando"
            @click="emit('ejecutar-validaciones')"
          >
            Ejecutar Validaciones
          </v-btn>

          <v-btn
            size="small"
            color="primary"
            variant="flat"
            prepend-icon="mdi-refresh"
            :loading="evaluando && !evaluandoValidaciones"
            :disabled="evaluando"
            @click="emit('verificar')"
          >
            Verificar Estado
          </v-btn>
        </div>
      </v-card-title>

      <v-card-text class="pa-4">
        <LiqInputPanel :esley="true" @submit="emit('verificar')" />

        <v-alert
          v-if="error"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-3"
        >
          {{ error }}
        </v-alert>

        <v-alert
          v-if="periodoActivoOracle && !coincidePeriodoActivo"
          type="warning"
          variant="tonal"
          density="compact"
          icon="mdi-calendar-alert"
          class="mt-3 text-caption"
        >
          Estás consultando <strong>{{ filterStore.periodoString }}</strong>, pero el período activo en Oracle es
          <strong>{{ periodoActivoOracle }}</strong>. Para procesar el mes en curso o abrir el siguiente, revisá el Paso 1.
        </v-alert>

        <!-- Barra de progreso + Próximo paso sugerido -->
        <v-row class="mt-3" align="center">
          <v-col cols="12" md="7">
            <div class="d-flex justify-space-between text-caption font-weight-medium mb-1">
              <span>Avance del ciclo ({{ filterStore.liqStringLey }})</span>
              <span>
                <strong>{{ progreso.completados }} / {{ progreso.total }}</strong> pasos con evidencia ({{ progreso.porcentaje }}%)
                <span v-if="ultimaActualizacion" class="text-medium-emphasis ms-2">· {{ ultimaActualizacion }}</span>
              </span>
            </div>
            <v-progress-linear
              :model-value="progreso.porcentaje"
              :color="progreso.porcentaje === 100 ? 'success' : 'primary'"
              height="10"
              rounded
            ></v-progress-linear>
          </v-col>

          <v-col cols="12" md="5">
            <v-sheet
              v-if="proximoPaso"
              border
              rounded="lg"
              class="pa-2 px-3 d-flex align-center justify-space-between ga-2 bg-blue-lighten-5"
            >
              <div class="text-truncate">
                <div class="text-caption text-medium-emphasis">Siguiente paso sugerido</div>
                <div class="text-body-2 font-weight-bold text-primary text-truncate">
                  {{ proximoPaso.orden }}. {{ proximoPaso.titulo }}
                </div>
              </div>
              <v-btn
                size="small"
                color="primary"
                variant="flat"
                append-icon="mdi-arrow-right"
                @click="ejecutarAccionPaso(proximoPaso)"
              >
                Ir
              </v-btn>
            </v-sheet>
            <v-sheet
              v-else
              border
              rounded="lg"
              class="pa-2 px-3 d-flex align-center ga-2 bg-green-lighten-5 text-success"
            >
              <v-icon icon="mdi-check-decagram" />
              <span class="text-body-2 font-weight-bold">Ciclo completo: todas las etapas cuentan con evidencia.</span>
            </v-sheet>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <!-- Listado Ordenado por Fases (Pasos 1 a 11) -->
    <div v-for="grupo in pasosPorFase" :key="grupo.id" class="mb-4">
      <div class="d-flex align-center mb-2 px-1">
        <v-icon :icon="grupo.icono" :color="grupo.color" size="small" class="me-2" />
        <span class="text-subtitle-2 font-weight-bold text-uppercase" :class="`text-${grupo.color}`">
          {{ grupo.titulo }}
        </span>
      </div>

      <v-row dense>
        <v-col v-for="paso in grupo.pasos" :key="paso.id" cols="12">
          <v-card
            class="border elevation-0 mb-1"
            rounded="lg"
            :class="{
              'border-success': paso.estado === 'completado',
              'border-warning': paso.estado === 'con_advertencias',
              'border-error': paso.estado === 'bloqueado',
            }"
          >
            <v-card-text class="py-3 px-4">
              <div class="d-flex flex-wrap align-start justify-space-between ga-3">
                <!-- Izquierda: Número + Título + Evidencia + Precondiciones -->
                <div class="d-flex align-start flex-grow-1" style="min-width: 260px;">
                  <v-avatar
                    :color="metaEstado(paso.estado).color"
                    size="34"
                    class="me-3 text-white font-weight-bold flex-shrink-0"
                  >
                    {{ paso.orden }}
                  </v-avatar>

                  <div class="flex-grow-1">
                    <div class="d-flex align-center flex-wrap ga-2">
                      <span class="text-subtitle-2 font-weight-bold">{{ paso.titulo }}</span>

                      <v-chip
                        size="x-small"
                        :color="metaEstado(paso.estado).color"
                        variant="flat"
                        :prepend-icon="metaEstado(paso.estado).icono"
                        class="font-weight-bold"
                      >
                        {{ metaEstado(paso.estado).label }}
                      </v-chip>

                      <v-chip
                        v-if="paso.sp"
                        size="x-small"
                        variant="outlined"
                        color="blue-grey"
                      >
                        <code>{{ paso.sp }}</code>
                      </v-chip>
                    </div>

                    <div class="text-caption text-medium-emphasis mt-1">
                      {{ paso.descripcion }}
                    </div>

                    <!-- Evidencia real -->
                    <div class="text-caption mt-1 d-flex align-center ga-1">
                      <v-icon icon="mdi-database-eye-outline" size="x-small" color="primary" />
                      <strong>Estado real:</strong>
                      <span>{{ paso.resumenEvidencia }}</span>
                    </div>

                    <!-- Precondiciones -->
                    <div v-if="paso.precondicionesEvaluadas?.length" class="d-flex flex-wrap ga-1 mt-2">
                      <v-chip
                        v-for="pre in paso.precondicionesEvaluadas"
                        :key="pre.pasoId"
                        size="x-small"
                        :color="pre.cumplido ? 'success' : (pre.tipo === 'obligatoria' ? 'error' : 'warning')"
                        variant="tonal"
                        :prepend-icon="pre.cumplido ? 'mdi-check' : (pre.tipo === 'obligatoria' ? 'mdi-lock' : 'mdi-alert-outline')"
                      >
                        Requiere Paso {{ pre.pasoOrden }} ({{ pre.tipo === 'obligatoria' ? 'obligatorio' : 'recomendado' }})
                      </v-chip>
                    </div>

                    <!-- Alertas / Bloqueos detallados -->
                    <div v-if="paso.bloqueos?.length" class="mt-2">
                      <div
                        v-for="b in paso.bloqueos"
                        :key="b.pasoId"
                        class="text-caption text-error d-flex align-center ga-1"
                      >
                        <v-icon icon="mdi-lock-alert" size="x-small" color="error" />
                        <span>{{ b.motivo }}</span>
                      </div>
                    </div>
                    <div v-else-if="paso.alertas?.length" class="mt-2">
                      <div
                        v-for="(alerta, i) in paso.alertas"
                        :key="i"
                        class="text-caption text-warning-darken-2 d-flex align-center ga-1"
                      >
                        <v-icon icon="mdi-alert-circle-outline" size="x-small" color="warning" />
                        <span>{{ alerta }}</span>
                      </div>
                    </div>

                    <!-- Accesos rápidos a salidas del paso -->
                    <div v-if="paso.salidas?.length" class="d-flex flex-wrap ga-1 mt-2">
                      <v-btn
                        v-for="sal in paso.salidas"
                        :key="sal.route + sal.label"
                        size="x-small"
                        variant="tonal"
                        color="primary"
                        :prepend-icon="sal.icono"
                        @click="router.push(sal.route)"
                      >
                        {{ sal.label }}
                      </v-btn>
                    </div>
                  </div>
                </div>

                <!-- Derecha: Botón principal de acción -->
                <div class="d-flex align-center flex-shrink-0">
                  <v-btn
                    size="small"
                    :color="paso.estado === 'bloqueado' ? 'grey' : 'primary'"
                    :variant="paso.completado ? 'outlined' : 'flat'"
                    :disabled="paso.estado === 'bloqueado'"
                    :prepend-icon="paso.icono"
                    @click="ejecutarAccionPaso(paso)"
                  >
                    {{ paso.accion?.label || "Abrir" }}
                  </v-btn>
                </div>
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </div>

    <!-- Matriz Resumen de Salidas Finales de la Liquidación -->
    <v-card v-if="resumenSalidas.length" class="elevation-1 border mt-4" rounded="lg">
      <v-card-title class="d-flex align-center py-3 px-4 bg-grey-lighten-4 border-b">
        <v-icon icon="mdi-package-variant-closed-check" color="primary" class="me-2" />
        <div>
          <div class="text-subtitle-1 font-weight-bold">Salidas Disponibles de la Liquidación</div>
          <div class="text-caption text-medium-emphasis">
            Acceso centralizado a todos los reportes, PDFs, planillas Excel y archivos TXT generados por el ciclo.
          </div>
        </div>
      </v-card-title>

      <v-card-text class="pa-4">
        <v-row dense>
          <v-col v-for="sal in resumenSalidas" :key="sal.id" cols="12" sm="6" md="4">
            <v-card variant="outlined" rounded="lg" class="h-100 d-flex flex-column justify-space-between">
              <v-card-text class="pb-2">
                <div class="d-flex align-center justify-space-between mb-1">
                  <div class="d-flex align-center font-weight-bold text-body-2">
                    <v-icon :icon="sal.icono" :color="sal.disponible ? 'success' : 'grey'" size="small" class="me-2" />
                    {{ sal.titulo }}
                  </div>
                  <v-chip
                    size="x-small"
                    :color="sal.disponible ? 'success' : 'grey'"
                    variant="tonal"
                    class="font-weight-bold"
                  >
                    {{ sal.disponible ? "Disponible" : "Pendiente" }}
                  </v-chip>
                </div>
                <div class="text-caption text-medium-emphasis">{{ sal.formato }}</div>
                <div class="text-caption mt-1">{{ sal.detalle }}</div>
              </v-card-text>
              <v-card-actions class="pt-0 px-3 pb-3">
                <v-btn
                  block
                  size="small"
                  :color="sal.disponible ? 'primary' : 'grey-darken-1'"
                  :variant="sal.disponible ? 'tonal' : 'outlined'"
                  append-icon="mdi-open-in-new"
                  @click="router.push(sal.route)"
                >
                  Abrir salida
                </v-btn>
              </v-card-actions>
            </v-card>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>
  </div>
</template>
