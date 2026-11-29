<script setup>
import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import { exportarInconsistenciasExcel } from "../services/validacionExport.js";
import { useFilterStore } from "@/stores/filterStore";

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  resultados: {
    type: Array,
    default: () => [],
  },
  codigoReglaFiltrada: {
    type: String,
    default: null,
  },
});

const emit = defineEmits(["update:modelValue"]);
const router = typeof useRouter === "function" ? useRouter() : null;
const store = useFilterStore();

const search = ref("");
const descargando = ref(false);

const headers = [
  { title: "Regla", key: "codigoRegla", sortable: true, width: "110px" },
  { title: "Documento", key: "documento", sortable: true, width: "120px" },
  { title: "Agente", key: "nombreCompleto", sortable: true },
  { title: "Orden", key: "orden", align: "end", sortable: true, width: "90px" },
  { title: "Valor Observado", key: "valorObservado", sortable: true },
  { title: "Motivo", key: "motivo", sortable: false },
  { title: "Sugerencia", key: "sugerencia", sortable: false },
  { title: "Acción", key: "acciones", sortable: false, align: "center", width: "110px" },
];

const items = computed(() => {
  const lista = [];
  for (const r of props.resultados || []) {
    if (
      props.codigoReglaFiltrada &&
      r.codigo !== props.codigoReglaFiltrada &&
      r.id !== props.codigoReglaFiltrada
    ) {
      continue;
    }
    for (const inc of r.inconsistencias || []) {
      lista.push({
        ...inc,
        codigoRegla: r.codigo,
        tituloRegla: r.titulo,
        nivelRegla: r.nivel,
        nombreCompleto: `${inc.apellido || ""} ${inc.nombre || ""}`.trim() || "-",
      });
    }
  }

  if (!search.value) return lista;
  const q = search.value.toLowerCase().trim();
  return lista.filter(
    (x) =>
      String(x.documento).includes(q) ||
      String(x.nombreCompleto).toLowerCase().includes(q) ||
      String(x.codigoRegla).toLowerCase().includes(q) ||
      String(x.motivo).toLowerCase().includes(q)
  );
});

function onDescargarExcel() {
  descargando.value = true;
  try {
    exportarInconsistenciasExcel(props.resultados, store, props.codigoReglaFiltrada);
  } finally {
    descargando.value = false;
  }
}

function irAResolver(item) {
  emit("update:modelValue", false);
  const ruta = item.rutaSugerida || "/agentes";
  router.push({
    path: ruta,
    query: item.documento ? { busqueda: item.documento } : {},
  });
}

function cerrar() {
  emit("update:modelValue", false);
}
</script>

<template>
  <v-dialog
    :model-value="props.modelValue"
    max-width="1100"
    scrollable
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card rounded="lg" class="elevation-4">
      <v-card-title class="d-flex align-center justify-space-between bg-primary text-white py-3 px-4">
        <div class="d-flex align-center">
          <v-icon icon="mdi-shield-alert-outline" class="me-2" />
          <span class="text-h6 font-weight-bold">
            Detalle de Inconsistencias
            <template v-if="props.codigoReglaFiltrada">
              ({{ props.codigoReglaFiltrada }})
            </template>
          </span>
        </div>
        <v-btn icon="mdi-close" variant="text" color="white" density="comfortable" @click="cerrar" />
      </v-card-title>

      <v-card-text class="pa-4">
        <!-- Barra de Búsqueda y Exportación -->
        <v-row align="center" dense class="mb-3">
          <v-col cols="12" sm="8">
            <v-text-field
              v-model="search"
              density="compact"
              variant="outlined"
              label="Buscar por DNI, Agente o Motivo..."
              prepend-inner-icon="mdi-magnify"
              hide-details
              clearable
            />
          </v-col>
          <v-col cols="12" sm="4" class="d-flex justify-sm-end">
            <v-btn
              color="success"
              variant="elevated"
              prepend-icon="mdi-file-excel"
              :disabled="items.length === 0"
              :loading="descargando"
              class="w-100 w-sm-auto"
              @click="onDescargarExcel"
            >
              Exportar a Excel
            </v-btn>
          </v-col>
        </v-row>

        <!-- Tabla de Inconsistencias -->
        <v-data-table
          :headers="headers"
          :items="items"
          density="comfortable"
          class="border rounded elevation-1"
          hover
        >
          <template #item.codigoRegla="{ item }">
            <v-chip
              size="x-small"
              :color="item.nivelRegla === 'error' ? 'error' : 'warning'"
              class="font-weight-bold"
            >
              {{ item.codigoRegla }}
            </v-chip>
          </template>

          <template #item.valorObservado="{ item }">
            <span class="font-weight-medium text-error">
              {{ item.valorObservado }}
            </span>
          </template>

          <template #item.acciones="{ item }">
            <v-btn
              size="x-small"
              color="primary"
              variant="tonal"
              prepend-icon="mdi-open-in-new"
              @click="irAResolver(item)"
            >
              Resolver
            </v-btn>
          </template>

          <template #no-data>
            <div class="pa-6 text-center text-medium-emphasis">
              <v-icon icon="mdi-check-circle-outline" color="success" size="36" class="mb-2" />
              <div class="text-subtitle-1 font-weight-bold text-success">
                ¡Sin inconsistencias detectadas!
              </div>
              <div class="text-caption">
                Los datos analizados cumplen satisfactoriamente con las reglas de validación.
              </div>
            </div>
          </template>
        </v-data-table>
      </v-card-text>

      <v-divider />

      <v-card-actions class="px-4 py-2 bg-grey-lighten-4">
        <div class="text-caption text-medium-emphasis">
          Total observados: <strong>{{ items.length }}</strong>
        </div>
        <v-spacer />
        <v-btn variant="plain" @click="cerrar">
          Cerrar
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
