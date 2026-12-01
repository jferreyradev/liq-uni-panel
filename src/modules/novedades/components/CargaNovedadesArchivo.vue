<script setup>
import { ref, computed } from 'vue'
import { useEndPoints } from '@/composables/useEndPoints'

// Composables de liq-panel para resolver la URL activa y cabeceras
const { apiBase, getBoletasHeaders, buildApiHeaders } = useEndPoints()

// Estados reactivos
const archivo = ref(null)
const lineas = ref([])
const isLeyendo = ref(false)
const isSubiendo = ref(false)
const mensajeExito = ref(null)
const mensajeError = ref(null)

// Opciones de base de datos
const truncateBefore = ref(true) // Recomendado true para tablas TMP
const isAtomic = ref(true)
const tablaDestino = ref('TMP_CADENA')
const columnaDestino = ref('CADENA')

// Cabeceras de la tabla de previsualización (Vuetify 3)
const headersPreview = [
  { title: '# Fila', key: 'idx', width: '80px', align: 'center' },
  { title: 'Cadena de Caracteres (Registro Crudo)', key: 'CADENA', align: 'start' }
]

// Muestra de las primeras 10 líneas para previsualizar
const previewItems = computed(() => {
  return lineas.value.slice(0, 10).map((cadena, i) => ({
    idx: i + 1,
    CADENA: cadena
  }))
})

// 1. Al seleccionar el archivo: leer texto en el navegador
async function onFileSelected(files) {
  const file = Array.isArray(files) ? files[0] : files
  lineas.value = []
  mensajeExito.value = null
  mensajeError.value = null

  if (!file) return

  isLeyendo.value = true
  try {
    const rawText = await file.text()
    // Dividir por renglones y limpiar vacíos
    lineas.value = rawText.split(/\r?\n/).filter(l => l.trim().length > 0)
  } catch (err) {
    mensajeError.value = `Error al leer el archivo: ${err.message}`
  } finally {
    isLeyendo.value = false
  }
}

// 2. Ejecutar la carga en la tabla Oracle
async function ejecutarCarga() {
  if (!archivo.value || lineas.value.length === 0) return

  isSubiendo.value = true
  mensajeExito.value = null
  mensajeError.value = null

  try {
    const file = Array.isArray(archivo.value) ? archivo.value[0] : archivo.value
    const baseUrl = apiBase.value.replace(/\/+$/, '')
    const colName = columnaDestino.value.trim().toUpperCase() || 'CADENA'

    // Obtener cabeceras de autenticación activas en liq-panel
    const headersFn = buildApiHeaders || getBoletasHeaders || (() => ({}))
    const authHeaders = headersFn()

    // --- PASO A: Enviar a /api/import/preview con cabecera de columna ---
    const csvContent = colName + '\n' + lineas.value.join('\n')
    const blobCsv = new Blob([csvContent], { type: 'text/csv' })

    const resPreview = await fetch(`${baseUrl}/api/import/preview`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(`${file.name}.csv`)
      },
      body: blobCsv
    })

    if (!resPreview.ok) {
      const errJson = await resPreview.json().catch(() => ({}))
      throw new Error(errJson.error || `Error ${resPreview.status} al preparar sesión en el servidor`)
    }

    const dataPreview = await resPreview.json()
    const uploadId = dataPreview.uploadId

    // --- PASO B: Ejecutar inserción en Oracle (/api/import/execute) ---
    const payloadExecute = {
      uploadId,
      tableName: tablaDestino.value.trim().toUpperCase(),
      mapping: { [colName]: colName },
      truncate: truncateBefore.value,
      atomic: isAtomic.value
    }

    const resExecute = await fetch(`${baseUrl}/api/import/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(payloadExecute)
    })

    if (!resExecute.ok) {
      const errJson = await resExecute.json().catch(() => ({}))
      throw new Error(errJson.error || `Error ${resExecute.status} en la inserción de Oracle`)
    }

    const dataExecute = await resExecute.json()
    const cantInsertada = dataExecute.rowsInserted || dataExecute.totalRows || lineas.value.length

    mensajeExito.value = `¡Carga exitosa! Se insertaron ${cantInsertada} registros en la tabla ${tablaDestino.value.toUpperCase()}.`
  } catch (err) {
    mensajeError.value = `Error en la carga: ${err.message}`
  } finally {
    isSubiendo.value = false
  }
}

// Limpiar formulario
function reset() {
  archivo.value = null
  lineas.value = []
  mensajeExito.value = null
  mensajeError.value = null
}
</script>

<template>
  <v-card class="elevation-1 border rounded-lg">
    <v-card-title class="d-flex align-center py-3 px-4 bg-primary text-white">
      <v-icon icon="mdi-file-upload-outline" class="me-2"></v-icon>
      <span class="text-h6 font-weight-bold">Carga de Novedades</span>
    </v-card-title>

    <v-card-subtitle class="pt-3 px-4 text-medium-emphasis">
      Importación masiva de archivos de texto plano / ancho fijo (ej. IPSST, descuentos externos) hacia la tabla temporal en Oracle.
    </v-card-subtitle>

    <v-card-text class="pt-4">
      <!-- Selector de Archivo -->
      <v-row>
        <v-col cols="12" md="8">
          <v-file-input
            v-model="archivo"
            label="Selecciona o arrastra el archivo de novedades (.11, .txt, .dat, etc.)"
            prepend-icon="mdi-text-box-outline"
            variant="outlined"
            density="comfortable"
            accept="*"
            :loading="isLeyendo"
            show-size
            clearable
            @update:model-value="onFileSelected"
          ></v-file-input>
        </v-col>

        <v-col cols="12" md="4" class="d-flex align-center">
          <v-chip v-if="lineas.length > 0" color="success" variant="tonal" size="large" class="font-weight-bold">
            <v-icon icon="mdi-check-circle-outline" start></v-icon>
            {{ lineas.length }} registros detectados
          </v-chip>
        </v-col>
      </v-row>

      <!-- Opciones de Destino -->
      <v-row v-if="lineas.length > 0" class="mt-0">
        <v-col cols="12" sm="6" md="4">
          <v-text-field
            v-model="tablaDestino"
            label="Tabla destino en Oracle"
            variant="outlined"
            density="compact"
            class="text-uppercase"
          ></v-text-field>
        </v-col>

        <v-col cols="12" sm="6" md="4">
          <v-text-field
            v-model="columnaDestino"
            label="Columna donde se inserta el renglón"
            variant="outlined"
            density="compact"
            class="text-uppercase"
          ></v-text-field>
        </v-col>

        <v-col cols="12" md="4" class="d-flex align-center gap-4">
          <v-checkbox
            v-model="truncateBefore"
            label="Vaciar tabla antes de cargar (TRUNCATE)"
            color="primary"
            density="compact"
            hide-details
          ></v-checkbox>
        </v-col>
      </v-row>

      <!-- Alertas de Éxito / Error -->
      <v-alert v-if="mensajeExito" type="success" variant="tonal" class="my-3" closable>
        {{ mensajeExito }}
      </v-alert>

      <v-alert v-if="mensajeError" type="error" variant="tonal" class="my-3" closable>
        {{ mensajeError }}
      </v-alert>

      <!-- Previsualización de Registros -->
      <div v-if="lineas.length > 0" class="mt-4">
        <div class="text-caption text-medium-emphasis mb-2">
          Muestra de las primeras 10 cadenas encontradas:
        </div>

        <v-data-table
          :headers="headersPreview"
          :items="previewItems"
          density="compact"
          class="border elevation-0 rounded font-monospace text-caption"
          hide-default-footer
        ></v-data-table>
      </div>
    </v-card-text>

    <!-- Barra de Acciones -->
    <v-card-actions class="px-4 pb-4">
      <v-spacer></v-spacer>
      <v-btn
        v-if="lineas.length > 0"
        variant="text"
        color="secondary"
        @click="reset"
        :disabled="isSubiendo"
      >
        Limpiar
      </v-btn>
      <v-btn
        color="primary"
        variant="flat"
        prepend-icon="mdi-database-import"
        :disabled="!archivo || lineas.length === 0 || isSubiendo"
        :loading="isSubiendo"
        @click="ejecutarCarga"
      >
        Cargar {{ lineas.length }} registros en {{ tablaDestino }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>
