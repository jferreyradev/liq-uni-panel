<script setup>
import { ref, computed, onMounted } from "vue";
import { LiqInputPanel } from "@/shared/components";
import { useFilterStore } from "@/stores/filterStore";
import { useValidaciones } from "../composables/useValidaciones.js";
import ValidacionesDialog from "../components/ValidacionesDialog.vue";

const store = useFilterStore();
const {
  validando,
  resultados,
  resumen,
  errorGeneral,
  ultimaEjecucion,
  ejecutarValidaciones,
  ejecutarReglaIndividual,
  descargarExcel,
} = useValidaciones();

const filtroEstado = ref("todas"); // 'todas' | 'inconsistencias' | 'errores'
const dialogoDetalle = ref(false);
const reglaSeleccionada = ref(null);

const reglasFiltradas = computed(() => {
  if (filtroEstado.value === "inconsistencias") {
    return resultados.value.filter((r) => !r.ok);
  }
  if (filtroEstado.value === "errores") {
    return resultados.value.filter((r) => !r.ok && r.nivel === "error");
  }
  return resultados.value;
});

async function onEjecutarTodo() {
  await ejecutarValidaciones({ store });
}

function verDetalleRegla(regla) {
  reglaSeleccionada.value = regla ? regla.codigo : null;
  dialogoDetalle.value = true;
}

function verTodasInconsistencias() {
  reglaSeleccionada.value = null;
  dialogoDetalle.value = true;
}

function onDescargarExcel() {
  descargarExcel(store);
}

onMounted(() => {
  // Carga inicial automática de validaciones con el filtro activo
  onEjecutarTodo();
});
</script>

<template>
  <v-container>
    <!-- Tarjeta Principal con Título y Filtros -->
    <v-card class="elevation-1 border mb-4" rounded="lg">
      <v-card-title class="d-flex align-center justify-space-between flex-wrap py-3 px-4 bg-primary text-white">
        <div class="d-flex align-center">
          <v-icon icon="mdi-shield-search" class="me-2" />
          <span class="text-h6 font-weight-bold">Control y Validación de Liquidación</span>
        </div>
        <div class="d-flex align-center ga-2 mt-2 mt-sm-0">
          <v-btn
            color="white"
            variant="elevated"
            class="text-primary font-weight-bold"
            prepend-icon="mdi-refresh"
            :loading="validando"
            @click="onEjecutarTodo"
          >
            Ejecutar Validaciones
          </v-btn>
          <v-btn
            v-if="resumen.tieneInconsistencias"
            color="success"
            variant="elevated"
            prepend-icon="mdi-file-excel"
            class="font-weight-bold"
            @click="onDescargarExcel"
          >
            Exportar Excel
          </v-btn>
        </div>
      </v-card-title>

      <!-- Panel de Selección de Período y Filtros -->
      <v-card-text class="pt-3 pb-1">
        <LiqInputPanel :esley="true" @submit="onEjecutarTodo" />
      </v-card-text>

      <!-- Subtítulo Informativo de Contexto -->
      <div class="px-4 py-2 bg-grey-lighten-4 d-flex align-center justify-space-between flex-wrap ga-2 border-t">
        <div class="text-caption text-medium-emphasis d-flex align-center">
          <v-icon icon="mdi-information-outline" size="small" class="me-1 text-primary" />
          <span>
            Período: <strong>{{ store.periodoString }}</strong> |
            {{ store.liqString }} |
            <strong>{{ store.ley ? 'Ley Especial (1)' : 'Liquidación Efectivo (0)' }}</strong>
          </span>
        </div>
        <div v-if="ultimaEjecucion" class="text-caption text-medium-emphasis">
          Última ejecución: <strong>{{ ultimaEjecucion.toLocaleTimeString() }}</strong>
        </div>
      </div>
    </v-card>

    <!-- Error General si ocurrió al conectar con API -->
    <v-alert
      v-if="errorGeneral"
      type="error"
      variant="tonal"
      closable
      class="mb-4"
    >
      {{ errorGeneral }}
    </v-alert>

    <!-- Tarjetas de Métricas Ejecutivas -->
    <v-row dense class="mb-4">
      <v-col cols="6" sm="3">
        <v-card rounded="lg" class="border elevation-1 pa-3 text-center bg-grey-lighten-5">
          <div class="text-caption text-medium-emphasis font-weight-bold">Reglas Analizadas</div>
          <div class="text-h4 font-weight-bold text-primary">{{ resumen.totalReglas }}</div>
        </v-card>
      </v-col>
      <v-col cols="6" sm="3">
        <v-card rounded="lg" class="border elevation-1 pa-3 text-center bg-red-lighten-5">
          <div class="text-caption text-error font-weight-bold">Inconsistencias Críticas</div>
          <div class="text-h4 font-weight-bold text-error">{{ resumen.totalErrores }}</div>
        </v-card>
      </v-col>
      <v-col cols="6" sm="3">
        <v-card rounded="lg" class="border elevation-1 pa-3 text-center bg-amber-lighten-5">
          <div class="text-caption text-warning-darken-3 font-weight-bold">Advertencias</div>
          <div class="text-h4 font-weight-bold text-warning-darken-3">{{ resumen.totalAdvertencias }}</div>
        </v-card>
      </v-col>
      <v-col cols="6" sm="3">
        <v-card rounded="lg" class="border elevation-1 pa-3 text-center bg-green-lighten-5">
          <div class="text-caption text-success font-weight-bold">Validaciones Correctas</div>
          <div class="text-h4 font-weight-bold text-success">{{ resumen.totalReglasValidas }}</div>
        </v-card>
      </v-col>
    </v-row>

    <!-- Filtros de Listado y Barra de Acciones Rápidas -->
    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
      <v-btn-toggle
        v-model="filtroEstado"
        mandatory
        density="compact"
        color="primary"
        variant="outlined"
      >
        <v-btn value="todas">
          Todas ({{ resultados.length }})
        </v-btn>
        <v-btn value="inconsistencias">
          Con Observaciones ({{ resumen.totalErrores + resumen.totalAdvertencias }})
        </v-btn>
        <v-btn value="errores">
          Solo Errores ({{ resumen.totalErrores }})
        </v-btn>
      </v-btn-toggle>

      <v-btn
        v-if="resumen.tieneInconsistencias"
        color="primary"
        variant="tonal"
        size="small"
        prepend-icon="mdi-format-list-bulleted"
        @click="verTodasInconsistencias"
      >
        Ver Todas las Observaciones ({{ resumen.totalInconsistencias }})
      </v-btn>
    </div>

    <!-- Indicador de Carga -->
    <div v-if="validando" class="pa-8 text-center text-medium-emphasis">
      <v-progress-circular indeterminate color="primary" size="48" class="mb-3" />
      <div class="text-subtitle-1">Auditando y comprobando reglas de liquidación...</div>
    </div>

    <!-- Lista de Tarjetas de Validación -->
    <v-row v-else dense>
      <v-col
        v-for="regla in reglasFiltradas"
        :key="regla.codigo"
        cols="12"
        md="6"
      >
        <v-card
          rounded="lg"
          class="border elevation-1 h-100 d-flex flex-column"
          :class="{
            'border-error': !regla.ok && regla.nivel === 'error',
            'border-warning': !regla.ok && regla.nivel === 'warning',
          }"
        >
          <v-card-title class="d-flex align-center justify-space-between py-2 px-3 bg-grey-lighten-4">
            <div class="d-flex align-center">
              <v-chip
                size="small"
                :color="regla.nivel === 'error' ? 'error' : 'warning'"
                class="font-weight-bold me-2"
              >
                {{ regla.codigo }}
              </v-chip>
              <span class="text-subtitle-2 font-weight-bold">{{ regla.titulo }}</span>
            </div>
            <v-chip
              size="small"
              :color="regla.ok ? 'success' : regla.nivel === 'error' ? 'error' : 'warning'"
              variant="flat"
              class="font-weight-medium"
            >
              <v-icon
                start
                :icon="regla.ok ? 'mdi-check-circle' : 'mdi-alert-circle'"
              />
              {{ regla.ok ? 'Correcto' : `${regla.totalInconsistencias} observados` }}
            </v-chip>
          </v-card-title>

          <v-card-text class="pt-3 pb-2 flex-grow-1">
            <div class="text-body-2 text-medium-emphasis mb-2">
              {{ regla.descripcion }}
            </div>
            <div v-if="!regla.ok" class="text-caption text-error bg-red-lighten-5 pa-2 rounded mb-2">
              <strong>Sugerencia:</strong> {{ regla.sugerencia }}
            </div>
            <div v-if="regla.duracionMs" class="text-caption text-disabled">
              Tiempo de verificación: {{ regla.duracionMs }} ms | Ámbito: {{ regla.ambito }}
            </div>
          </v-card-text>

          <v-divider />

          <v-card-actions class="px-3 py-1 bg-grey-lighten-5 d-flex justify-space-between">
            <v-btn
              size="small"
              variant="text"
              color="primary"
              prepend-icon="mdi-refresh"
              :loading="validando"
              @click="ejecutarReglaIndividual(regla.codigo, { store })"
            >
              Revalidar
            </v-btn>

            <v-btn
              v-if="!regla.ok"
              size="small"
              color="primary"
              variant="elevated"
              prepend-icon="mdi-eye"
              @click="verDetalleRegla(regla)"
            >
              Ver Detalle ({{ regla.totalInconsistencias }})
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <!-- Diálogo Modal Reutilizable con la Tabla Detallada -->
    <ValidacionesDialog
      v-model="dialogoDetalle"
      :resultados="resultados"
      :codigo-regla-filtrada="reglaSeleccionada"
    />
  </v-container>
</template>
