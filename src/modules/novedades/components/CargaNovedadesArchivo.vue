<script setup>
import { ref, computed, watch } from 'vue'
import { useEndPoints } from '@/composables/useEndPoints'
import { useFilterStore } from '@/stores/filterStore'
import { validarArchivoCadena } from '../utils/validarArchivoCadena'

// Composables y store de liq-panel
const { apiBase, getBoletasHeaders, buildApiHeaders } = useEndPoints()
const filterStore = useFilterStore()

// Estados reactivos
const archivo = ref(null)
const lineas = ref([])
const validacion = ref(null)
const formatoArchivo = ref('auto') // 'auto' | 'delimitado' | 'ancho_fijo'
const modoInsercion = ref('structured') // 'structured' (descompuesto) | 'raw' (cadena cruda)
const vistaPreviaModo = ref('parseada') // 'parseada' | 'cruda'
const isLeyendo = ref(false)
const isSubiendo = ref(false)
const mensajeExito = ref(null)
const mensajeError = ref(null)

// Opciones de base de datos
const truncateBefore = ref(true) // Recomendado true para tablas TMP
const isAtomic = ref(true)
const tablaDestino = ref('TMP_IPSST_CARGA')
const columnaDestino = ref('CADENA')
const periodoCarga = ref(filterStore.periodoDMY || '')

// Si cambia el modo de inserción, ajustar tabla destino sugerida automáticamente
watch(modoInsercion, (nuevoModo) => {
  if (nuevoModo === 'structured' && tablaDestino.value.trim().toUpperCase() === 'TMP_CADENA') {
    tablaDestino.value = 'TMP_IPSST_CARGA'
  } else if (nuevoModo === 'raw' && tablaDestino.value.trim().toUpperCase() === 'TMP_IPSST_CARGA') {
    tablaDestino.value = 'TMP_CADENA'
  }
})

// Re-validar al cambiar el selector de formato
watch(formatoArchivo, (fmt) => {
  if (lineas.value.length > 0) {
    validacion.value = validarArchivoCadena(lineas.value, fmt)
  }
})

const formatoOptions = [
  { title: 'Automático (detectar ; o ancho fijo)', value: 'auto' },
  { title: 'Delimitado por ";" (10 campos)', value: 'delimitado' },
  { title: 'Ancho fijo IPSST (81 caracteres)', value: 'ancho_fijo' }
]

// Cabeceras tabla descompuesta (columnas que se insertarán en TMP_IPSST_CARGA)
const headersParseados = [
  { title: 'ID', key: 'id', width: '70px', align: 'end' },
  { title: 'CELA', key: 'cela', align: 'center' },
  { title: 'CUIL', key: 'cuil', align: 'center' },
  { title: 'APELLIDO', key: 'apellido', align: 'start' },
  { title: 'NOMBRE', key: 'nombre', align: 'start' },
  { title: 'COD', key: 'cod', align: 'center' },
  { title: 'SUBCOD', key: 'subcod', align: 'center' },
  { title: 'VTO', key: 'vto', align: 'center' },
  { title: 'PER', key: 'per', align: 'center' },
  { title: 'IMPORTE', key: 'imp', align: 'end' },
  { title: 'CODIGO_EXTRA', key: 'codigo_extra', align: 'center' },
  { title: 'ESTADO', key: 'estado', align: 'center' }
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

const formatoDetectadoLabel = computed(() => {
  if (!validacion.value) return ''
  return validacion.value.formatoDetectado === 'ancho_fijo'
    ? 'Ancho fijo IPSST (81 chars)'
    : 'Delimitado por ";"'
})

// Muestra de los primeros 15 registros válidos descompuestos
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

// 1. Al seleccionar el archivo: leer texto y validar/descomponer fila por fila
async function onFileSelected(files) {
  const file = Array.isArray(files) ? files[0] : files
  lineas.value = []
  validacion.value = null
  mensajeExito.value = null
  mensajeError.value = null

  if (!file) return

  if (!periodoCarga.value && filterStore.periodoDMY) {
    periodoCarga.value = filterStore.periodoDMY
  }

  isLeyendo.value = true
  try {
    const rawText = await file.text()
    const parsedLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0)
    lineas.value = parsedLines

    if (parsedLines.length === 0) {
      mensajeError.value = 'El archivo seleccionado está vacío (0 líneas con datos).'
      return
    }

    validacion.value = validarArchivoCadena(parsedLines, formatoArchivo.value)
  } catch (err) {
    mensajeError.value = `Error al leer el archivo: ${err.message}`
  } finally {
    isLeyendo.value = false
  }
}

// 2. Ejecutar la carga en Oracle (inserta filas descompuestas o cadena cruda)
async function ejecutarCarga() {
  if (!archivo.value || lineas.value.length === 0 || !archivoValido.value) return

  isSubiendo.value = true
  mensajeExito.value = null
  mensajeError.value = null

  try {
    const baseUrl = apiBase.value.replace(/\/+$/, '')
    const tableName =
      tablaDestino.value.trim().toUpperCase() ||
      (modoInsercion.value === 'structured' ? 'TMP_IPSST_CARGA' : 'TMP_CADENA')

    const headersFn = buildApiHeaders || getBoletasHeaders || (() => ({}))
    const authHeaders = headersFn()

    let payload
    if (modoInsercion.value === 'structured') {
      const perStr = (periodoCarga.value || filterStore.periodoDMY || '').trim()
      const rows = (validacion.value?.registrosValidos || []).map((r) => ({
        ID: r.id,
        CELA: r.cela,
        CUIL: r.cuil,
        APELLIDO: r.apellido,
        NOMBRE: r.nombre,
        COD: r.cod,
        SUBCOD: r.subcod,
        VTO: r.vto,
        PER: r.per,
        IMPORTE: r.importe,
        CODIGO_EXTRA: r.codigo_extra,
        ESTADO: r.estado,
        ...(perStr ? { PERIODO: perStr } : {})
      }))

      payload = {
        rows,
        tableName,
        truncate: truncateBefore.value,
        atomic: isAtomic.value
      }
    } else {
      const columnName = columnaDestino.value.trim().toUpperCase() || 'CADENA'
      payload = {
        lines: lineas.value,
        tableName,
        columnName,
        truncate: truncateBefore.value,
        atomic: isAtomic.value
      }
    }

    const resImport = await fetch(`${baseUrl}/api/import/cadena`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    })

    if (!resImport.ok) {
      if (resImport.status === 404) {
        throw new Error(
          `El servidor API (${baseUrl}) aún no tiene habilitado /api/import/cadena (o la tabla "${tableName}" no existe). Actualizá y reiniciá node-apiliq en ese servidor.`
        )
      }
      const errJson = await resImport.json().catch(() => ({}))
      throw new Error(errJson.error || `Error ${resImport.status} al importar registros en Oracle`)
    }

    const dataExecute = await resImport.json()
    const cantInsertada = dataExecute.rowsInserted || dataExecute.totalRows || lineas.value.length
    const colsInfo =
      dataExecute.mappedColumns && Object.keys(dataExecute.mappedColumns).length > 0
        ? ` (${Object.values(dataExecute.mappedColumns).join(', ')})`
        : ''

    mensajeExito.value = `¡Carga exitosa! Se insertaron ${cantInsertada} registros en ${tableName}${colsInfo}.`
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
      Valida y descompone cada línea en columnas (<code>ID, CELA, CUIL, APELLIDO, NOMBRE, COD, SUBCOD, VTO, PER, IMPORTE, CODIGO_EXTRA, ESTADO, PERIODO</code>)
      para insertar directamente en Oracle. Soporta formato delimitado por <code>;</code> y ancho fijo IPSST (81 caracteres).
    </v-card-subtitle>

    <v-card-text class="pt-4">
      <!-- Selector de Archivo y Formato -->
      <v-row align="center">
        <v-col cols="12" md="7">
          <v-file-input
            v-model="archivo"
            label="Selecciona o arrastra el archivo de novedades (.11, .txt, .csv, .dat, etc.)"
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

        <v-col cols="12" md="5">
          <v-select
            v-model="formatoArchivo"
            :items="formatoOptions"
            label="Formato del archivo"
            variant="outlined"
            density="comfortable"
          ></v-select>
        </v-col>
      </v-row>

      <!-- Chips de Resumen de Validación -->
      <div v-if="validacion" class="d-flex flex-wrap align-center ga-2 mb-4">
        <v-chip
          :color="archivoValido ? 'success' : 'error'"
          variant="flat"
          size="default"
          class="font-weight-bold"
        >
          <v-icon :icon="archivoValido ? 'mdi-check-decagram' : 'mdi-alert-circle'" start></v-icon>
          {{ archivoValido ? 'Archivo válido' : 'Archivo inválido' }}
        </v-chip>

        <v-chip color="info" variant="tonal" size="small">
          Formato: {{ formatoDetectadoLabel }}
        </v-chip>

        <v-chip color="primary" variant="tonal" size="small">
          Total: {{ validacion.totalLineas }}
        </v-chip>

        <v-chip v-if="validacion.validasCount > 0" color="success" variant="tonal" size="small">
          Válidas: {{ validacion.validasCount }}
        </v-chip>

        <v-chip v-if="validacion.invalidasCount > 0" color="error" variant="tonal" size="small">
          Con errores: {{ validacion.invalidasCount }}
        </v-chip>

        <v-chip v-if="archivoValido" color="teal" variant="tonal" size="small">
          Total Importe: $ {{ formatImporte(validacion.totalImporte) }}
        </v-chip>
      </div>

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
          (formato analizado: <strong>{{ formatoDetectadoLabel }}</strong>).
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
          Validación exitosa: {{ validacion.validasCount }} registros listos para insertar descompuestos en {{ tablaDestino }}.
        </div>
        <div class="text-caption mt-1">
          Importe total calculado: <strong>$ {{ formatImporte(validacion.totalImporte) }}</strong>
          (regla aplicada: <code>99999999999 → 1</code>, resto <code>imp / 100</code>, <code>estado = 4</code>).
        </div>
      </v-alert>

      <!-- Advertencias no bloqueantes -->
      <v-alert
        v-if="validacion && validacion.advertenciasCount > 0"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-4"
      >
        <strong>{{ validacion.advertenciasCount }} advertencia(s):</strong>
        en algunas líneas el campo de apellido y nombre tiene una sola palabra, por lo que <code>NOMBRE</code> quedará vacío.
      </v-alert>

      <!-- Opciones de Destino en Oracle (solo si es válido) -->
      <v-row v-if="archivoValido" class="mt-0" align="center">
        <v-col cols="12" md="12" class="pb-1">
          <v-btn-toggle
            v-model="modoInsercion"
            mandatory
            density="compact"
            color="primary"
            variant="outlined"
          >
            <v-btn value="structured" size="small" prepend-icon="mdi-table-split-cell">
              Insertar descompuesto en columnas (TMP_IPSST_CARGA)
            </v-btn>
            <v-btn value="raw" size="small" prepend-icon="mdi-text-short">
              Insertar cadena cruda (TMP_CADENA)
            </v-btn>
          </v-btn-toggle>
        </v-col>

        <v-col cols="12" sm="6" md="4">
          <v-text-field
            v-model="tablaDestino"
            label="Tabla destino en Oracle (TMP_*)"
            variant="outlined"
            density="compact"
            class="text-uppercase"
            hide-details
          ></v-text-field>
        </v-col>

        <v-col v-if="modoInsercion === 'structured'" cols="12" sm="6" md="4">
          <v-text-field
            v-model="periodoCarga"
            label="Período (DD/MM/YYYY, si existe col. PERIODO)"
            placeholder="01/11/2026"
            variant="outlined"
            density="compact"
            hide-details
          ></v-text-field>
        </v-col>

        <v-col v-else cols="12" sm="6" md="4">
          <v-text-field
            v-model="columnaDestino"
            label="Columna destino para la cadena"
            variant="outlined"
            density="compact"
            class="text-uppercase"
            hide-details
          ></v-text-field>
        </v-col>

        <v-col cols="12" md="4" class="d-flex align-center">
          <v-checkbox
            v-model="truncateBefore"
            label="Vaciar tabla antes de cargar (TRUNCATE / DELETE)"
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
            Vista previa de los primeros {{ Math.min(15, lineas.length) }} registros que se insertarán:
          </div>

          <v-btn-toggle
            v-model="vistaPreviaModo"
            mandatory
            density="compact"
            color="primary"
            variant="outlined"
          >
            <v-btn value="parseada" size="x-small" prepend-icon="mdi-table-eye">
              Columnas descompuestas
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
