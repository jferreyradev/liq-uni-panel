<script setup>
import { ref, computed } from 'vue'
import { useEndPoints } from '@/composables/useEndPoints'
import { validarArchivoCadena } from '../utils/validarArchivoCadena'

// Composables de liq-panel para resolver la URL activa y cabeceras
const { apiBase, getBoletasHeaders, buildApiHeaders } = useEndPoints()

// Estados reactivos
const archivo = ref(null)
const lineas = ref([])
const validacion = ref(null)
const vistaPreviaModo = ref('parseada') // 'parseada' | 'cruda'
const isLeyendo = ref(false)
const isSubiendo = ref(false)
const mensajeExito = ref(null)
const mensajeError = ref(null)

// Opciones de base de datos
const truncateBefore = ref(true) // Recomendado true para tablas TMP
const isAtomic = ref(true)
const tablaDestino = ref('TMP_CADENA')
const columnaDestino = ref('CADENA')

// Cabeceras tabla parseada (estructura SQL TMP_CADENA)
const headersParseados = [
  { title: '# Fila', key: 'linea', width: '70px', align: 'center' },
  { title: 'ID', key: 'id', align: 'end' },
  { title: 'CELA', key: 'cela', align: 'center' },
  { title: 'CUIL', key: 'cuil', align: 'center' },
  { title: 'Apellido', key: 'apellido', align: 'start' },
  { title: 'Nombre', key: 'nombre', align: 'start' },
  { title: 'Cod', key: 'cod', align: 'center' },
  { title: 'Subcod', key: 'subcod', align: 'center' },
  { title: 'Vto', key: 'vto', align: 'center' },
  { title: 'Per', key: 'per', align: 'center' },
  { title: 'Imp', key: 'imp', align: 'end' },
  { title: 'Cuota', key: 'cuota', align: 'center' },
  { title: 'Estado', key: 'estado', align: 'center' }
]

// Cabeceras tabla cruda
const headersCrudos = [
  { title: '# Fila', key: 'idx', width: '80px', align: 'center' },
  { title: 'Cadena de Caracteres (Registro Crudo)', key: 'CADENA', align: 'start' }
]

// Cabeceras tabla de errores
const headersErrores = [
  { title: '# Fila', key: 'linea', width: '80px', align: 'center' },
  { title: 'Motivo de rechazo', key: 'detalle', align: 'start' },
  { title: 'Contenido de la línea', key: 'raw', align: 'start' }
]

const archivoValido = computed(() => Boolean(validacion.value?.esValido))

// Muestra de los primeros 15 registros válidos parseados
const previewParseados = computed(() => {
  return (validacion.value?.registrosValidos || []).slice(0, 15)
})

// Muestra de las primeras 15 líneas crudas
const previewCrudos = computed(() => {
  return lineas.value.slice(0, 15).map((cadena, i) => ({
    idx: i + 1,
    CADENA: cadena
  }))
})

// Muestra de hasta 50 errores para no saturar el DOM
const erroresPreview = computed(() => {
  return (validacion.value?.erroresPorLinea || []).slice(0, 50).map((e) => ({
    linea: e.linea,
    detalle: e.errores.join(' | '),
    raw: e.raw
  }))
})

function formatImporte(val) {
  const num = Number(val)
  if (!Number.isFinite(num)) return '-'
  return num.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

// 1. Al seleccionar el archivo: leer texto y validar estructura fila por fila
async function onFileSelected(files) {
  const file = Array.isArray(files) ? files[0] : files
  lineas.value = []
  validacion.value = null
  mensajeExito.value = null
  mensajeError.value = null

  if (!file) return

  isLeyendo.value = true
  try {
    const rawText = await file.text()
    const parsedLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0)
    lineas.value = parsedLines

    if (parsedLines.length === 0) {
      mensajeError.value = 'El archivo seleccionado está vacío (0 líneas con datos).'
      return
    }

    validacion.value = validarArchivoCadena(parsedLines)
  } catch (err) {
    mensajeError.value = `Error al leer el archivo: ${err.message}`
  } finally {
    isLeyendo.value = false
  }
}

// 2. Ejecutar la carga en la tabla Oracle (solo si el archivo pasó la validación)
async function ejecutarCarga() {
  if (!archivo.value || lineas.value.length === 0 || !archivoValido.value) return

  isSubiendo.value = true
  mensajeExito.value = null
  mensajeError.value = null

  try {
    const baseUrl = apiBase.value.replace(/\/+$/, '')
    const tableName = tablaDestino.value.trim().toUpperCase() || 'TMP_CADENA'
    const columnName = columnaDestino.value.trim().toUpperCase() || 'CADENA'

    // Obtener cabeceras de autenticación activas en liq-panel (X-API-Key / Bearer JWT)
    const headersFn = buildApiHeaders || getBoletasHeaders || (() => ({}))
    const authHeaders = headersFn()

    // Enviar directamente en una sola petición segura a /api/import/cadena
    const resImport = await fetch(`${baseUrl}/api/import/cadena`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        lines: lineas.value,
        tableName,
        columnName,
        truncate: truncateBefore.value,
        atomic: isAtomic.value
      })
    })

    if (!resImport.ok) {
      if (resImport.status === 404) {
        throw new Error(
          `El servidor API (${baseUrl}) aún no tiene habilitado /api/import/cadena. Actualizá y reiniciá node-apiliq en ese servidor.`
        )
      }
      const errJson = await resImport.json().catch(() => ({}))
      throw new Error(errJson.error || `Error ${resImport.status} al importar registros en Oracle`)
    }

    const dataExecute = await resImport.json()
    const cantInsertada = dataExecute.rowsInserted || dataExecute.totalRows || lineas.value.length

    mensajeExito.value = `¡Carga exitosa! Se insertaron ${cantInsertada} registros validados en la tabla ${tableName}.`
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
  validacion.value = null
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
      Validación automática e importación de archivos delimitados por punto y coma (<code>;</code>) con 10 campos:
      <code>id;cela;cuil;apellido nombre;cod;subcod;vto;per;imp;cuota</code>.
    </v-card-subtitle>

    <v-card-text class="pt-4">
      <!-- Selector de Archivo -->
      <v-row align="center">
        <v-col cols="12" md="7">
          <v-file-input
            v-model="archivo"
            label="Selecciona o arrastra el archivo de novedades (.txt, .csv, .11, .dat, etc.)"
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

        <v-col cols="12" md="5" class="d-flex flex-wrap align-center ga-2 pb-5">
          <v-chip
            v-if="validacion"
            :color="archivoValido ? 'success' : 'error'"
            variant="flat"
            size="default"
            class="font-weight-bold"
          >
            <v-icon :icon="archivoValido ? 'mdi-check-decagram' : 'mdi-alert-circle'" start></v-icon>
            {{ archivoValido ? 'Archivo válido' : 'Archivo inválido' }}
          </v-chip>

          <v-chip v-if="validacion" color="primary" variant="tonal" size="small">
            Total: {{ validacion.totalLineas }}
          </v-chip>

          <v-chip v-if="validacion && validacion.validasCount > 0" color="success" variant="tonal" size="small">
            Válidas: {{ validacion.validasCount }}
          </v-chip>

          <v-chip v-if="validacion && validacion.invalidasCount > 0" color="error" variant="tonal" size="small">
            Con errores: {{ validacion.invalidasCount }}
          </v-chip>

          <v-chip v-if="validacion && archivoValido" color="teal" variant="tonal" size="small">
            Total Imp: $ {{ formatImporte(validacion.totalImporte) }}
          </v-chip>
        </v-col>
      </v-row>

      <!-- Resultado de Validación: INVÁLIDO -->
      <v-alert
        v-if="validacion && !archivoValido"
        type="error"
        variant="tonal"
        border="start"
        class="mb-4"
      >
        <div class="font-weight-bold mb-1">
          El archivo no es válido y no puede cargarse en {{ tablaDestino }}.
        </div>
        <div class="text-body-2">
          Se detectaron <strong>{{ validacion.invalidasCount }}</strong> de
          <strong>{{ validacion.totalLineas }}</strong> líneas con errores de estructura o tipo de dato
          (se esperan 10 campos separados por <code>;</code>:
          <code>id;cela;cuil;apellido nombre;cod;subcod;vto;per;imp;cuota</code>).
        </div>
      </v-alert>

      <!-- Resultado de Validación: VÁLIDO -->
      <v-alert
        v-if="validacion && archivoValido"
        type="success"
        variant="tonal"
        border="start"
        class="mb-4"
      >
        <div class="font-weight-bold">
          Validación exitosa: los {{ validacion.validasCount }} registros cumplen el formato esperado (estado = 4).
        </div>
        <div class="text-caption mt-1">
          Importe total calculado: <strong>$ {{ formatImporte(validacion.totalImporte) }}</strong>
          (regla aplicada: <code>99999999999 → 1</code>, resto <code>imp / 100</code>).
        </div>
      </v-alert>

      <!-- Advertencias no bloqueantes (ej: campo 4 con una sola palabra) -->
      <v-alert
        v-if="validacion && validacion.advertenciasCount > 0"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-4"
      >
        <strong>{{ validacion.advertenciasCount }} advertencia(s):</strong>
        en algunas líneas el campo 4 (apellido y nombre) contiene una sola palabra, por lo que <code>nombre</code> quedará vacío.
      </v-alert>

      <!-- Opciones de Destino (solo si el archivo es válido) -->
      <v-row v-if="archivoValido" class="mt-0">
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

      <!-- Alertas de Éxito / Error de operación -->
      <v-alert v-if="mensajeExito" type="success" variant="tonal" class="my-3" closable>
        {{ mensajeExito }}
      </v-alert>

      <v-alert v-if="mensajeError" type="error" variant="tonal" class="my-3" closable>
        {{ mensajeError }}
      </v-alert>

      <!-- Tabla de Errores (si el archivo es inválido) -->
      <div v-if="validacion && !archivoValido && erroresPreview.length > 0" class="mt-3">
        <div class="text-caption text-error font-weight-bold mb-2">
          Detalle de errores detectados
          <span v-if="validacion.invalidasCount > 50">
            (mostrando los primeros 50 de {{ validacion.invalidasCount }})
          </span>:
        </div>

        <v-data-table
          :headers="headersErrores"
          :items="erroresPreview"
          density="compact"
          class="border elevation-0 rounded text-caption"
          :items-per-page="10"
        >
          <template #item.raw="{ item }">
            <code class="text-caption">{{ item.raw.length > 90 ? item.raw.slice(0, 90) + '…' : item.raw }}</code>
          </template>
        </v-data-table>
      </div>

      <!-- Previsualización de Registros Válidos -->
      <div v-if="archivoValido && lineas.length > 0" class="mt-4">
        <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
          <div class="text-caption text-medium-emphasis">
            Vista previa de los primeros {{ Math.min(15, lineas.length) }} registros:
          </div>

          <v-btn-toggle
            v-model="vistaPreviaModo"
            mandatory
            density="compact"
            color="primary"
            variant="outlined"
          >
            <v-btn value="parseada" size="x-small" prepend-icon="mdi-table-eye">
              Columnas SQL
            </v-btn>
            <v-btn value="cruda" size="x-small" prepend-icon="mdi-code-tags">
              Cadena cruda
            </v-btn>
          </v-btn-toggle>
        </div>

        <v-data-table
          v-if="vistaPreviaModo === 'parseada'"
          :headers="headersParseados"
          :items="previewParseados"
          density="compact"
          class="border elevation-0 rounded text-caption"
          hide-default-footer
        >
          <template #item.imp="{ item }">
            <span class="font-weight-medium">$ {{ formatImporte(item.imp) }}</span>
            <v-chip
              v-if="item.esImporteEspecial"
              size="x-small"
              color="info"
              variant="tonal"
              class="ms-1"
            >
              99999999999→1
            </v-chip>
          </template>
          <template #item.estado="{ item }">
            <v-chip size="x-small" color="primary" variant="tonal">{{ item.estado }}</v-chip>
          </template>
        </v-data-table>

        <v-data-table
          v-else
          :headers="headersCrudos"
          :items="previewCrudos"
          density="compact"
          class="border elevation-0 rounded font-monospace text-caption"
          hide-default-footer
        ></v-data-table>
      </div>
    </v-card-text>

    <!-- Barra de Acciones -->
    <v-card-actions class="px-4 pb-4">
      <div v-if="validacion && !archivoValido" class="text-caption text-error d-flex align-center">
        <v-icon icon="mdi-lock-outline" size="small" class="me-1"></v-icon>
        Corregí el archivo para habilitar la carga en {{ tablaDestino }}.
      </div>
      <v-spacer></v-spacer>
      <v-btn
        v-if="archivo || lineas.length > 0"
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
        :disabled="!archivo || !archivoValido || lineas.length === 0 || isSubiendo"
        :loading="isSubiendo"
        @click="ejecutarCarga"
      >
        Cargar {{ validacion?.validasCount || 0 }} registros en {{ tablaDestino }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>
