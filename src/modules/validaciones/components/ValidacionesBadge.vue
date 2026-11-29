<script setup>
import { computed } from "vue";

const props = defineProps({
  resumen: {
    type: Object,
    default: () => ({
      totalErrores: 0,
      totalAdvertencias: 0,
      totalInconsistencias: 0,
    }),
  },
  loading: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(["click"]);

const color = computed(() => {
  if (props.loading) return "grey";
  if (props.resumen?.totalErrores > 0) return "error";
  if (props.resumen?.totalAdvertencias > 0) return "warning";
  if (props.resumen?.totalInconsistencias === 0 && props.resumen?.totalReglas > 0) return "success";
  return "primary";
});

const icon = computed(() => {
  if (props.resumen?.totalErrores > 0) return "mdi-alert-circle";
  if (props.resumen?.totalAdvertencias > 0) return "mdi-alert";
  if (props.resumen?.totalInconsistencias === 0 && props.resumen?.totalReglas > 0) return "mdi-check-circle";
  return "mdi-shield-search";
});
</script>

<template>
  <v-btn
    :color="color"
    variant="tonal"
    density="comfortable"
    :prepend-icon="icon"
    :loading="loading"
    class="font-weight-medium text-none"
    @click="emit('click')"
  >
    <template v-if="resumen?.totalInconsistencias > 0">
      {{ resumen.totalInconsistencias }} observacion(es)
    </template>
    <template v-else-if="resumen?.totalReglas > 0">
      Datos consistentes
    </template>
    <template v-else>
      Validar datos
    </template>
  </v-btn>
</template>
