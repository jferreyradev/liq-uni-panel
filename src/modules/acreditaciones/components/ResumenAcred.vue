<script setup>
import { computed } from "vue";
import { RepoHeader } from "@/shared/components";
import { useFilterStore } from "@/stores/filterStore";
import { useEndPoints } from "@/composables/useEndPoints";
import { useFetch } from "@/composables/useFetch";
import { financial, agregaTitulosExcel } from "@/utils/reportes.js";
import { utils, writeFileXLSX } from "xlsx";
import { generarNombreResumenExcel } from "../services/acreditacionDescargas.js";
import { esRegistroBloqueado, etiquetaEstadoBloqueo } from "../utils/estadoBloqueo";

const { apiBase, getBoletasHeaders, buildApiHeaders } = useEndPoints();
const store = useFilterStore();

function useResumenAcred(getId) {
  const headersFn = buildApiHeaders || getBoletasHeaders || (() => ({}));
  return useFetch(
    () => `${apiBase.value}/api/view/resumenAcred?${getId()}`,
    () => ({ headers: headersFn() })
  );
}

const { data, error, isPending } = useResumenAcred(() => store.filterStringLey);

const resumenTotales = computed(() => {
  const lista = Array.isArray(data.value) ? data.value : [];
  let cantActivos = 0;
  let impActivos = 0;
  let cantBloqueados = 0;
  let impBloqueados = 0;
  for (const row of lista) {
    const cant = Number(row.CANTIDAD) || 0;
    const imp = Number(row.IMPORTE) || 0;
    if (esRegistroBloqueado(row)) {
      cantBloqueados += cant;
      impBloqueados += imp;
    } else {
      cantActivos += cant;
      impActivos += imp;
    }
  }
  return { cantActivos, impActivos, cantBloqueados, impBloqueados };
});

const getVto = (vto) => {
  if (vto) {
    const d = vto.split("-");
    return `${d[1]}/${d[0]}`;
  }
  return null;
};

const getPeriodo = (per) => {
  if (per) {
    const p = per.split("-");
    return `${p[0]}_${p[1]}`;
  }
  return null;
};

const headers = [
  {
    title: "Periodo",
    align: "start",
    key: "PERIODO",
  },
  {
    title: "Fecha dev",
    align: "start",
    key: "FECHADEV",
  },
  {
    title: "Importe",
    align: "end",
    key: "IMPORTE",
  },
  {
    title: "Cantidad",
    align: "end",
    key: "CANTIDAD",
  },
  {
    title: "Bloqueo",
    align: "start",
    key: "BLOQ",
  },
  {
    title: "Es Ley",
    align: "start",
    key: "ESLEY",
  },
];

function exportFile() {
  if (!data.value || data.value.length === 0) return;

  const map1 = data.value.map((x) => {
    return [
      getVto(x.PERIODO),
      getVto(x.FECHADEV),
      x.IMPORTE,
      x.CANTIDAD,
      etiquetaEstadoBloqueo(x),
      Number(x.ESLEY) === 1 ? "Ley Especial (1)" : "Efectivo (0)",
    ];
  });

  const titulosTabla = [
    "Periodo",
    "Fecha dev",
    "Importe",
    "Cantidad",
    "Bloqueo",
    "Es Ley",
  ];
  const filtros = store.liqString;
  const tituloReporte = "Resumen Acreditaciones";
  agregaTitulosExcel(map1, tituloReporte, filtros, titulosTabla);
  const ws = utils.aoa_to_sheet(map1);

  ws["!cols"] = [
    { wch: 15 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 25 },
    { wch: 15 },
  ];
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, "Data");

  writeFileXLSX(wb, generarNombreResumenExcel(store), {
    compression: true,
  });
}
</script>

<template>
  <v-container class="px-0">
    <RepoHeader title="Resumen Acreditaciones" :subtitle="store.liqStringLey || store.liqString">
      <v-btn
        color="primary"
        :disabled="!data || data.length === 0"
        @click="exportFile"
      >
        Descargar
      </v-btn>
    </RepoHeader>

    <v-row v-if="data && data.length > 0" dense class="mt-2 mb-2">
      <v-col cols="12" sm="6">
        <v-card variant="outlined" rounded="lg" class="pa-3 border-success bg-green-lighten-5">
          <div class="text-caption text-success font-weight-medium">A Acreditar (Acreditable)</div>
          <div class="d-flex align-baseline justify-space-between">
            <span class="text-subtitle-1 font-weight-bold text-success">{{ resumenTotales.cantActivos }} cargos</span>
            <span class="text-subtitle-2 font-weight-bold text-success">$ {{ financial(resumenTotales.impActivos) }}</span>
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" sm="6">
        <v-card
          variant="outlined"
          rounded="lg"
          class="pa-3"
          :class="resumenTotales.cantBloqueados > 0 ? 'border-error bg-red-lighten-5' : 'bg-white'"
        >
          <div class="text-caption text-error font-weight-medium d-flex align-center">
            <v-icon icon="mdi-lock" size="x-small" class="me-1" />
            Bloqueado (Excluido del banco)
          </div>
          <div class="d-flex align-baseline justify-space-between">
            <span class="text-subtitle-1 font-weight-bold text-error">{{ resumenTotales.cantBloqueados }} cargos</span>
            <span class="text-subtitle-2 font-weight-bold text-error">$ {{ financial(resumenTotales.impBloqueados) }}</span>
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-row class="ma-0">
      <div v-if="isPending" class="py-2 text-center text-medium-emphasis">
        <v-progress-circular indeterminate color="primary" size="20" class="me-2" />
        loading...
      </div>
      <div v-else-if="error" class="text-error py-2">
        No se puede obtener los datos solicitados.
      </div>
      <v-data-table
        v-else-if="data && data.length > 0"
        class="text-caption w-100 border rounded"
        hover
        density="compact"
        :items="data"
        :headers="headers"
      >
        <template #item="{ item }">
          <tr class="pa-0 ma-0" :class="esRegistroBloqueado(item) ? 'bg-red-lighten-5' : ''">
            <td class="text-right py-1">{{ getVto(item.PERIODO) }}</td>
            <td class="text-left py-1">{{ getVto(item.FECHADEV) }}</td>
            <td class="text-right py-1 font-weight-medium">{{ financial(item.IMPORTE) }}</td>
            <td class="text-right py-1">{{ item.CANTIDAD }}</td>
            <td class="text-left py-1">
              <v-chip
                size="x-small"
                :color="esRegistroBloqueado(item) ? 'error' : 'success'"
                :variant="esRegistroBloqueado(item) ? 'flat' : 'tonal'"
                class="font-weight-bold"
              >
                <v-icon start size="x-small">
                  {{ esRegistroBloqueado(item) ? "mdi-lock" : "mdi-check-circle" }}
                </v-icon>
                {{ esRegistroBloqueado(item) ? "Bloqueado" : "Acreditable" }}
              </v-chip>
            </td>
            <td class="text-left py-1">
              <v-chip
                size="x-small"
                :color="Number(item.ESLEY) === 1 ? 'purple-darken-1' : 'primary'"
                variant="tonal"
              >
                {{ Number(item.ESLEY) === 1 ? "Ley Especial (1)" : "Efectivo (0)" }}
              </v-chip>
            </td>
          </tr>
        </template>
      </v-data-table>
      <div v-else class="py-2 text-medium-emphasis">
        Sin datos para mostrar.
      </div>
    </v-row>
  </v-container>
</template>
