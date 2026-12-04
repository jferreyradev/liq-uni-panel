<script setup>
import { computed } from "vue";

const props = defineProps({
  paso: {
    type: Object,
    default: null,
  },
});

const emit = defineEmits(["ir-a-paso"]);

const tieneBloqueos = computed(() => (props.paso?.bloqueos?.length || 0) > 0);
const tieneAlertas = computed(() => (props.paso?.alertas?.length || 0) > 0);
const primerBloqueo = computed(() => props.paso?.bloqueos?.[0] || null);
</script>

<template>
  <div v-if="paso" class="mb-3">
    <!-- Bloqueo por precondición obligatoria -->
    <v-alert
      v-if="tieneBloqueos"
      type="error"
      variant="tonal"
      density="compact"
      icon="mdi-lock-alert-outline"
      class="text-caption"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-2">
        <div>
          <strong>Precondición obligatoria pendiente para Paso {{ paso.orden }} ({{ paso.titulo }}):</strong>
          <ul class="ps-4 mb-0 mt-1">
            <li v-for="b in paso.bloqueos" :key="b.pasoId">
              Paso {{ b.pasoOrden }} ({{ b.pasoTitulo }}): {{ b.motivo }}
            </li>
          </ul>
        </div>
        <v-btn
          v-if="primerBloqueo"
          size="x-small"
          color="error"
          variant="flat"
          prepend-icon="mdi-arrow-left"
          @click="emit('ir-a-paso', primerBloqueo.pasoId)"
        >
          Ir al Paso {{ primerBloqueo.pasoOrden }}
        </v-btn>
      </div>
    </v-alert>

    <!-- Advertencias recomendadas -->
    <v-alert
      v-else-if="tieneAlertas"
      type="warning"
      variant="tonal"
      density="compact"
      icon="mdi-alert-outline"
      class="text-caption"
    >
      <strong>Advertencias antes de ejecutar Paso {{ paso.orden }}:</strong>
      <ul class="ps-4 mb-0 mt-1">
        <li v-for="(alerta, idx) in paso.alertas" :key="idx">{{ alerta }}</li>
      </ul>
    </v-alert>

    <!-- Estado cumplido / listo -->
    <v-alert
      v-else-if="paso.completado"
      type="success"
      variant="tonal"
      density="compact"
      icon="mdi-check-circle-outline"
      class="text-caption"
    >
      <strong>Paso {{ paso.orden }} ya cuenta con evidencia:</strong> {{ paso.resumenEvidencia }}.
    </v-alert>
  </div>
</template>
