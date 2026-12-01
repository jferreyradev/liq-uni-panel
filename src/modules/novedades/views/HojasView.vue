<script setup>
import HojasList from "../components/HojasList.vue";
import NovHaberesList from "../components/NovHaberesList.vue";
import NovVariasList from "../components/NovVariasList.vue";
import NovAltasList from "../components/NovAltasList.vue";
import CargaNovedadesArchivo from "../components/CargaNovedadesArchivo.vue";
import { ref } from "vue";

const activeTab = ref("hojas");
const hojaEdicion = ref(null);
const titulo = ref("Listado de hojas");
const tipoHoja = ref(-1);

function setHojaEdicion(hoja) {
  hojaEdicion.value = hoja;
  if (hoja !== null) {
    titulo.value = "Editar registros de Hoja: " + (hoja?.ID ?? hoja?.Id ?? "");
    tipoHoja.value = hoja?.TIPOHOJAID ?? -1;
  } else {
    titulo.value = "Listado de hojas";
    tipoHoja.value = -1;
  }
}

let filtroString = null;
let filtroCampos = null;
let filtros = {
  setFiltrosCampos: (pFiltroString, pFiltroCampos) => {
    filtroString = pFiltroString;
    filtroCampos = pFiltroCampos;
  },
  getFiltroString: () => filtroString,
  getFiltroCampos: () => filtroCampos,
};
</script>

<template>
  <v-container>
    <!-- Encabezado Principal de Hojas y Carga de Novedades -->
    <v-card class="elevation-1 border mb-4" rounded="lg">
      <v-card-title class="d-flex align-center py-3 px-4 bg-primary text-white">
        <v-icon
          :icon="activeTab === 'carga' ? 'mdi-file-upload-outline' : 'mdi-notebook-edit-outline'"
          class="me-2"
        ></v-icon>
        <span class="text-h6 font-weight-bold">
          {{ activeTab === 'carga' ? 'Carga de Novedades' : titulo }}
        </span>
      </v-card-title>

      <v-tabs v-model="activeTab" color="primary" bg-color="surface" density="comfortable">
        <v-tab value="hojas" prepend-icon="mdi-notebook-edit-outline">
          Hojas de Novedades
        </v-tab>
        <v-tab value="carga" prepend-icon="mdi-file-upload-outline">
          Carga de Novedades
          <v-chip size="x-small" color="primary" variant="flat" class="ms-2 font-weight-bold">
            NUEVO
          </v-chip>
        </v-tab>
      </v-tabs>
    </v-card>

    <v-row v-if="activeTab === 'hojas'">
      <HojasList
        v-if="tipoHoja == -1"
        :setHojaEdicion="setHojaEdicion"
        :filtros="filtros"
      ></HojasList>
      <NovHaberesList
        v-else-if="tipoHoja == 1"
        :setHojaEdicion="setHojaEdicion"
        :hojaEditar="hojaEdicion"
      ></NovHaberesList>
      <NovVariasList
        v-else-if="tipoHoja == 4"
        :setHojaEdicion="setHojaEdicion"
        :hojaEditar="hojaEdicion"
      ></NovVariasList>
      <NovAltasList
        v-else-if="tipoHoja == 5"
        :setHojaEdicion="setHojaEdicion"
        :hojaEditar="hojaEdicion"
      ></NovAltasList>
    </v-row>

    <v-row v-else-if="activeTab === 'carga'">
      <v-col cols="12" class="px-0">
        <CargaNovedadesArchivo />
      </v-col>
    </v-row>
  </v-container>
</template>
