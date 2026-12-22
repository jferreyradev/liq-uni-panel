<script setup>
import { ref, computed, watch } from "vue";
import { RepoHeader } from "@/shared/components";
import { useFilterStore } from "@/stores/filterStore";
import { useEndPoints } from "@/composables/useEndPoints";
import { useFetch } from "@/composables/useFetch";
import { financial, agregaTitulosExcel } from "@/utils/reportes.js";
import { getFechaToAPIFromMMYYYY, getFechaToAPIFromDDMMYYYY } from "@/utils/formatos";
import { utils, writeFileXLSX } from "xlsx";
import { generarNombreDetalleExcel } from "../services/acreditacionDescargas.js";
import { ejecutarSP } from "@/shared/services/apiService";
import { isSpOk, resolveSpErrorCode, extractSpMessage } from "@/utils/spRespuesta";
import {
  esRegistroBloqueado,
  etiquetaEstadoBloqueo,
  obtenerReparticionItem,
  obtenerClaveAcreditacion,
  resumirAcreditaciones,
  registrarBloqueoLocal,
  eliminarBloqueoLocal,
} from "../utils/estadoBloqueo";

const emit = defineEmits(["resumen-actualizado"]);

const SP_BLOQUEAR = "sp/fn_bloquearCtaBco";
const SP_DESBLOQUEAR = "sp/fn_desbloquearCtaBco";

const { apiBase, getBoletasHeaders, buildApiHeaders } = useEndPoints();
const store = useFilterStore();
const preview = ref(true);
const refreshTrigger = ref(0);

// Búsqueda y Filtros
const busquedaCargo = ref("");
const filtroEstado = ref("todos"); // "todos" | "activos" | "bloqueados"

// Selección y Diálogo de Bloqueo / Desbloqueo
const seleccionados = ref([]);
const mostrarDialogoBloqueo = ref(false);
const accionActual = ref("bloquear"); // "bloquear" | "desbloquear"
const itemsABloquear = ref([]);
const modoBloqueoEsLey = ref(store.ley ? 1 : 0);
const isBloqueando = ref(false);
const bloqueandoId = ref(null);

const esDesbloqueo = computed(() => accionActual.value === "desbloquear");
const spActual = computed(() => (esDesbloqueo.value ? SP_DESBLOQUEAR : SP_BLOQUEAR));

// Alertas
const mostrarAlert = ref(false);
const alertMensaje = ref("");
const alertTipo = ref("success");

function useResumenAcred(getId) {
  const headersFn = buildApiHeaders || getBoletasHeaders || (() => ({}));
  return useFetch(
    () => {
      void refreshTrigger.value;
      return `${apiBase.value}/api/view/detalleAcred?${getId()}`;
    },
    () => ({ headers: headersFn() })
  );
}

const { data, error, isPending } = useResumenAcred(() => store.filterStringLey);

const getVto = (vto) => {
  if (vto) {
    const d = vto.split("-");
    if (d.length >= 2) {
      return `${d[1]}/${d[0]}`;
    }
    return vto;
  }
  return "-";
};

const getPeriodo = (per) => {
  if (per) {
    const p = per.split("-");
    return `${p[0]}_${p[1]}`;
  }
  return null;
};

const headers = [
  { title: "Acciones", key: "acciones", sortable: false, align: "center", width: "130px" },
  { title: "Bloqueo", key: "Bloq", value: (item) => (esRegistroBloqueado(item) ? 1 : 0), align: "center", width: "120px", sortable: true },
  { title: "Rep.", key: "Rep", value: (item) => obtenerReparticionItem(item), align: "end", width: "75px", sortable: true },
  { title: "Orden", key: "Orden", value: (item) => item.Orden ?? item.ORDEN, align: "end", sortable: true },
  { title: "CUIL", key: "CUIL", value: (item) => item.CUIL ?? item.cuil, align: "start", sortable: true },
  { title: "Apellido", key: "Apellido", value: (item) => item.Apellido ?? item.APELLIDO, align: "start", sortable: true },
  { title: "Nombre", key: "Nombre", value: (item) => item.Nombre ?? item.NOMBRE, align: "start", sortable: true },
  { title: "Neto", key: "Neto", value: (item) => item.Neto ?? item.NETO, align: "end", sortable: true },
  { title: "Haberes", key: "Haberes", value: (item) => item.Haberes ?? item.HABERES, align: "end", sortable: true },
  { title: "Retenciones", key: "Retenciones", value: (item) => item.Retenciones ?? item.RETENCIONES ?? item.RETEN, align: "end", sortable: true },
  { title: "CBU", key: "CBU", value: (item) => item.CBU ?? item.cbu, align: "start", sortable: true },
  { title: "Entidad", key: "Entidad", value: (item) => item.Entidad ?? item.ENTIDAD ?? item.nombre, align: "start", sortable: true },
  { title: "Uni Org", key: "UniOrg", value: (item) => item.UniOrg ?? item.UNIORG ?? item.NROGRAL, align: "end", sortable: true },
];

const itemsFiltrados = computed(() => {
  if (!data.value || !Array.isArray(data.value)) return [];
  if (filtroEstado.value === "activos") {
    return data.value.filter((x) => !esRegistroBloqueado(x));
  }
  if (filtroEstado.value === "bloqueados") {
    return data.value.filter((x) => esRegistroBloqueado(x));
  }
  return data.value;
});

const resumenDatos = computed(() => resumirAcreditaciones(data.value));

const totalActivos = computed(() => resumenDatos.value.activos);
const totalBloqueados = computed(() => resumenDatos.value.bloqueados);

watch(
  resumenDatos,
  (nuevo) => {
    emit("resumen-actualizado", nuevo);
  },
  { immediate: true }
);

const seleccionadosBloqueados = computed(() =>
  seleccionados.value.filter((x) => esRegistroBloqueado(x))
);

function getRowProps({ item }) {
  return esRegistroBloqueado(item) ? { class: "fila-bloqueada" } : {};
}

function abrirConfirmacionIndividual(item, accion = null) {
  const estaBloqueado = esRegistroBloqueado(item);
  accionActual.value = accion || (estaBloqueado ? "desbloquear" : "bloquear");
  itemsABloquear.value = [item];
  modoBloqueoEsLey.value = item.ESLEY !== undefined ? Number(item.ESLEY) : (store.ley ? 1 : 0);
  mostrarDialogoBloqueo.value = true;
}

function abrirConfirmacionMultiple(accion = "bloquear") {
  const esDesbloq = accion === "desbloquear";
  const objetivo = esDesbloq ? seleccionadosBloqueados.value : seleccionados.value;
  if (objetivo.length === 0) return;
  accionActual.value = esDesbloq ? "desbloquear" : "bloquear";
  itemsABloquear.value = [...objetivo];
  modoBloqueoEsLey.value = store.ley ? 1 : 0;
  mostrarDialogoBloqueo.value = true;
}

function normalizarFechaApi(valor) {
  if (!valor) return getFechaToAPIFromMMYYYY(store.periodoDMY);
  const str = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) return str;
  return getFechaToAPIFromDDMMYYYY(str) || getFechaToAPIFromMMYYYY(str) || str;
}

async function ejecutarBloqueoCtaBco() {
  if (itemsABloquear.value.length === 0) return;

  isBloqueando.value = true;
  mostrarAlert.value = false;
  let exitosos = 0;
  let fallidos = 0;
  let ultimoError = "";
  let ultimoMensajeOk = "";
  const detallesError = [];

  const endpointSp = spActual.value;
  const accionTexto = esDesbloqueo.value ? "desbloqueó" : "bloqueó";
  const accionInfinitivo = esDesbloqueo.value ? "desbloquear" : "bloquear";

  for (const item of itemsABloquear.value) {
    const ordenActual = item.Orden ?? item.ORDEN ?? item.LIQUIDACIONID;
    bloqueandoId.value = ordenActual;

    let esLeyVal = item.ESLEY !== undefined ? Number(item.ESLEY) : (store.ley ? 1 : 0);
    if (modoBloqueoEsLey.value === 0) esLeyVal = 0;
    else if (modoBloqueoEsLey.value === 1) esLeyVal = 1;

    const payload = {
      vIDREP: obtenerReparticionItem(item) || Number(store.serverIdRep) || 400,
      vORDEN: Number(item.Orden ?? item.ORDEN),
      vTIPOLIQ: Number(item.TIPOLIQUIDACIONID ?? store.tipoliq ?? 1),
      vNROADI: item.GRUPOADICIONALID !== undefined ? Number(item.GRUPOADICIONALID) : (Number(store.nroadi) || 0),
      vPERIODO: normalizarFechaApi(item.PERIODO),
      vVTO: normalizarFechaApi(item.FECHADEV || item.PERIODO),
      vESLEY: Number(esLeyVal),
    };

    try {
      const res = await ejecutarSP(endpointSp, payload);
      if (isSpOk(res)) {
        exitosos++;
        const ctxLocal = {
          periodoDMY: store.periodoDMY,
          tipoliq: payload.vTIPOLIQ,
          nroadi: payload.vNROADI,
        };
        if (esDesbloqueo.value) {
          eliminarBloqueoLocal(ctxLocal, item, esLeyVal, payload.vIDREP);
        } else {
          registrarBloqueoLocal(ctxLocal, item, esLeyVal, payload.vIDREP);
        }
        const msgOk = extractSpMessage(res, "");
        if (msgOk) ultimoMensajeOk = msgOk;
      } else {
        fallidos++;
        const codigo = resolveSpErrorCode(res);
        const detalle = extractSpMessage(res, "Error al ejecutar el procedimiento");
        ultimoError = codigo && codigo !== -1 ? `(Código ${codigo}) ${detalle}` : detalle;
        detallesError.push(`Orden #${ordenActual}: ${ultimoError}`);
      }
    } catch (err) {
      fallidos++;
      ultimoError = err.message || "Error al procesar";
      detallesError.push(`Orden #${ordenActual}: ${ultimoError}`);
    }
  }

  bloqueandoId.value = null;
  isBloqueando.value = false;
  mostrarDialogoBloqueo.value = false;

  const resumenErrores = detallesError.length > 0 ? detallesError.join(" | ") : ultimoError;

  if (exitosos > 0) {
    const sufijoSalida = ultimoMensajeOk ? ` — ${ultimoMensajeOk}` : "";
    alertTipo.value = fallidos > 0 ? "warning" : "success";
    alertMensaje.value = fallidos > 0
      ? `Se procesaron ${exitosos} liquidaciones, pero fallaron ${fallidos}: ${resumenErrores}`
      : `Se ${accionTexto} exitosamente la cuenta bancaria para ${exitosos} liquidación(es).${sufijoSalida}`;
    mostrarAlert.value = true;
    seleccionados.value = [];
    itemsABloquear.value = [];
    refreshTrigger.value++;
  } else {
    alertTipo.value = "error";
    alertMensaje.value = `No se pudo ${accionInfinitivo} la cuenta bancaria: ${resumenErrores}`;
    mostrarAlert.value = true;
  }
}

function exportFile() {
  if (!data.value || data.value.length === 0) return;

  const map1 = (itemsFiltrados.value || data.value).map((x) => {
    return [
      obtenerReparticionItem(x) || "",
      x.Orden ?? x.ORDEN,
      x.CUIL ?? x.cuil,
      x.Apellido ?? x.APELLIDO,
      x.Nombre ?? x.NOMBRE,
      x.Haberes ?? x.HABERES,
      x.Retenciones ?? x.RETENCIONES ?? x.RETEN,
      x.Neto ?? x.NETO,
      x.CBU ?? x.cbu,
      x.Entidad ?? x.ENTIDAD ?? x.nombre,
      x.UniOrg ?? x.UNIORG ?? x.NROGRAL,
      etiquetaEstadoBloqueo(x),
    ];
  });

  const titulosTabla = [
    "Rep",
    "Orden",
    "CUIL",
    "Apellido",
    "Nombre",
    "Haberes",
    "Retenciones",
    "Neto",
    "CBU",
    "Entidad",
    "Uni Org",
    "Estado Bloqueo",
  ];
  const filtros = store.liqString;
  const tituloReporte = "Detalle Acreditaciones";
  agregaTitulosExcel(map1, tituloReporte, filtros, titulosTabla);
  const ws = utils.aoa_to_sheet(map1);

  ws["!cols"] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 15 },
    { wch: 20 },
    { wch: 20 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
    { wch: 25 },
    { wch: 20 },
    { wch: 15 },
    { wch: 14 },
  ];
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, "Data");

  writeFileXLSX(wb, generarNombreDetalleExcel(store), {
    compression: true,
  });
}
</script>

<template>
  <v-container class="px-0">
    <RepoHeader title="Detalle Acreditaciones" :subtitle="store.liqStringLey || store.liqString">
      <v-btn
        :color="preview ? 'secondary' : 'primary'"
        variant="outlined"
        :prepend-icon="preview ? 'mdi-chevron-up' : 'mdi-table'"
        @click="preview = !preview"
      >
        {{ preview ? "Ocultar Tabla" : "Mostrar Tabla" }}
      </v-btn>
      <v-btn
        color="primary"
        prepend-icon="mdi-file-excel"
        :disabled="!data || data.length === 0"
        @click="exportFile"
      >
        Descargar Excel
      </v-btn>
    </RepoHeader>

    <!-- Alerta de Operación -->
    <v-alert
      v-model="mostrarAlert"
      :type="alertTipo"
      variant="tonal"
      density="comfortable"
      closable
      class="mt-2 mb-3"
    >
      {{ alertMensaje }}
    </v-alert>

    <v-row v-if="preview" class="ma-0">
      <div v-if="isPending" class="py-4 text-center text-medium-emphasis w-100">
        <v-progress-circular indeterminate color="primary" size="24" class="me-2" />
        Cargando detalle de liquidaciones...
      </div>
      <div v-else-if="error" class="text-error py-3 w-100">
        No se puede obtener los datos solicitados.
      </div>
      <div v-else class="w-100">
        <!-- Tarjetas de Resumen: Total, Activos a Acreditar y Bloqueados -->
        <v-row dense class="mb-3">
          <v-col cols="12" sm="4">
            <v-card
              variant="outlined"
              rounded="lg"
              class="pa-3 cursor-pointer"
              :class="filtroEstado === 'todos' ? 'border-primary bg-blue-lighten-5' : 'bg-white'"
              @click="filtroEstado = 'todos'"
            >
              <div class="text-caption text-medium-emphasis">Total en Detalle</div>
              <div class="d-flex align-baseline justify-space-between">
                <span class="text-h6 font-weight-bold text-primary">{{ resumenDatos.total }} cargos</span>
                <span class="text-caption font-weight-bold">$ {{ financial(resumenDatos.netoTotal) }}</span>
              </div>
            </v-card>
          </v-col>
          <v-col cols="12" sm="4">
            <v-card
              variant="outlined"
              rounded="lg"
              class="pa-3 cursor-pointer"
              :class="filtroEstado === 'activos' ? 'border-success bg-green-lighten-5' : 'bg-white'"
              @click="filtroEstado = 'activos'"
            >
              <div class="text-caption text-success font-weight-medium">A Acreditar (Activos)</div>
              <div class="d-flex align-baseline justify-space-between">
                <span class="text-h6 font-weight-bold text-success">{{ resumenDatos.activos }} cargos</span>
                <span class="text-caption font-weight-bold text-success">$ {{ financial(resumenDatos.netoActivos) }}</span>
              </div>
            </v-card>
          </v-col>
          <v-col cols="12" sm="4">
            <v-card
              variant="outlined"
              rounded="lg"
              class="pa-3 cursor-pointer"
              :class="
                filtroEstado === 'bloqueados' || totalBloqueados > 0
                  ? 'border-error bg-red-lighten-5'
                  : 'bg-white'
              "
              @click="filtroEstado = 'bloqueados'"
            >
              <div class="text-caption text-error font-weight-medium d-flex align-center">
                <v-icon icon="mdi-lock" size="x-small" class="me-1" />
                Bloqueados (Excluidos del banco)
              </div>
              <div class="d-flex align-baseline justify-space-between">
                <span class="text-h6 font-weight-bold text-error">{{ resumenDatos.bloqueados }} cargos</span>
                <span class="text-caption font-weight-bold text-error">$ {{ financial(resumenDatos.netoBloqueados) }}</span>
              </div>
            </v-card>
          </v-col>
        </v-row>

        <!-- Aviso Destacado cuando hay Bloqueados -->
        <v-alert
          v-if="totalBloqueados > 0 && filtroEstado !== 'bloqueados'"
          type="error"
          variant="tonal"
          border="start"
          density="compact"
          icon="mdi-lock-alert"
          class="mb-3 text-caption"
        >
          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <span>
              Hay <strong>{{ totalBloqueados }} cargo(s) bloqueado(s)</strong> (Neto excluido:
              <strong>$ {{ financial(resumenDatos.netoBloqueados) }}</strong>) que no se acreditarán en banco.
            </span>
            <v-btn
              size="x-small"
              color="error"
              variant="flat"
              prepend-icon="mdi-filter-outline"
              @click="filtroEstado = 'bloqueados'"
            >
              Ver solo bloqueados
            </v-btn>
          </div>
        </v-alert>

        <!-- Barra de Búsqueda de Cargo y Filtros Rápidos -->
        <v-card class="mb-3 border" rounded="lg" variant="outlined">
          <v-card-text class="py-2 px-3 bg-grey-lighten-5">
            <v-row align="center" dense>
              <!-- Buscador de Cargo -->
              <v-col cols="12" sm="5" md="4">
                <v-text-field
                  v-model="busquedaCargo"
                  prepend-inner-icon="mdi-magnify"
                  label="Buscar cargo (Orden, DNI, Apellido)..."
                  placeholder="Ej: 261, 12414451, DIAZ..."
                  variant="outlined"
                  density="compact"
                  hide-details
                  clearable
                />
              </v-col>

              <!-- Filtro de Estado de Bloqueo -->
              <v-col cols="12" sm="7" md="4" class="d-flex align-center ga-1">
                <v-btn-toggle
                  v-model="filtroEstado"
                  mandatory
                  density="compact"
                  color="primary"
                  variant="outlined"
                >
                  <v-btn value="todos" size="small">
                    Todos ({{ data?.length || 0 }})
                  </v-btn>
                  <v-btn value="activos" size="small" color="success">
                    Activos ({{ totalActivos }})
                  </v-btn>
                  <v-btn value="bloqueados" size="small" color="error">
                    Bloqueados ({{ totalBloqueados }})
                  </v-btn>
                </v-btn-toggle>
              </v-col>

              <!-- Botones de Acción Masiva Bloquear / Desbloquear -->
              <v-col cols="12" sm="12" md="4" class="d-flex justify-end align-center flex-wrap ga-2">
                <v-btn
                  color="warning"
                  size="small"
                  prepend-icon="mdi-lock-outline"
                  :disabled="seleccionados.length === 0 || isBloqueando"
                  :loading="isBloqueando && !esDesbloqueo"
                  @click="abrirConfirmacionMultiple('bloquear')"
                >
                  Bloquear ({{ seleccionados.length }})
                </v-btn>
                <v-btn
                  color="success"
                  variant="tonal"
                  size="small"
                  prepend-icon="mdi-lock-open-variant-outline"
                  :disabled="seleccionadosBloqueados.length === 0 || isBloqueando"
                  :loading="isBloqueando && esDesbloqueo"
                  @click="abrirConfirmacionMultiple('desbloquear')"
                >
                  Desbloquear ({{ seleccionadosBloqueados.length }})
                </v-btn>
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>

        <!-- Tabla de Datos con Selección Múltiple -->
        <v-data-table
          v-model="seleccionados"
          show-select
          return-object
          :item-value="obtenerClaveAcreditacion"
          :row-props="getRowProps"
          class="text-caption border rounded elevation-1"
          hover
          density="compact"
          :items="itemsFiltrados"
          :headers="headers"
          :search="busquedaCargo"
          no-data-text="Sin datos para mostrar con los filtros actuales."
        >
          <!-- Slot Acciones -->
          <template #[`item.acciones`]="{ item }">
            <v-btn
              v-if="esRegistroBloqueado(item)"
              size="x-small"
              color="success"
              variant="tonal"
              prepend-icon="mdi-lock-open-variant"
              class="font-weight-bold text-none"
              :loading="bloqueandoId === (item.Orden ?? item.ORDEN ?? item.LIQUIDACIONID)"
              @click.stop="abrirConfirmacionIndividual(item, 'desbloquear')"
            >
              Desbloquear
            </v-btn>
            <v-btn
              v-else
              size="x-small"
              color="warning"
              variant="tonal"
              prepend-icon="mdi-lock"
              class="font-weight-bold text-none"
              :loading="bloqueandoId === (item.Orden ?? item.ORDEN ?? item.LIQUIDACIONID)"
              @click.stop="abrirConfirmacionIndividual(item, 'bloquear')"
            >
              Bloquear
            </v-btn>
          </template>

          <!-- Slot Bloqueo -->
          <template #[`item.Bloq`]="{ item }">
            <v-chip
              size="x-small"
              :color="esRegistroBloqueado(item) ? 'error' : 'success'"
              :variant="esRegistroBloqueado(item) ? 'flat' : 'tonal'"
              class="font-weight-bold"
            >
              <v-icon start size="x-small">
                {{ esRegistroBloqueado(item) ? "mdi-lock" : "mdi-check-circle" }}
              </v-icon>
              {{ esRegistroBloqueado(item) ? "Bloqueado" : "Activo" }}
            </v-chip>
          </template>

          <!-- Slot Repartición -->
          <template #[`item.Rep`]="{ item }">
            <span>{{ obtenerReparticionItem(item) || "-" }}</span>
          </template>

          <!-- Slot Orden -->
          <template #[`item.Orden`]="{ item }">
            <span class="font-weight-bold text-primary">#{{ item.Orden ?? item.ORDEN }}</span>
          </template>

          <!-- Slot Neto -->
          <template #[`item.Neto`]="{ item }">
            <span class="font-weight-bold text-success">{{ financial(item.Neto ?? item.NETO) }}</span>
          </template>

          <!-- Slot Haberes -->
          <template #[`item.Haberes`]="{ item }">
            <span>{{ financial(item.Haberes ?? item.HABERES) }}</span>
          </template>

          <!-- Slot Retenciones -->
          <template #[`item.Retenciones`]="{ item }">
            <span>{{ financial(item.Retenciones ?? item.RETENCIONES ?? item.RETEN) }}</span>
          </template>

          <!-- Slot CBU -->
          <template #[`item.CBU`]="{ item }">
            <span class="font-mono text-caption">{{ item.CBU ?? item.cbu ?? "-" }}</span>
          </template>

          <!-- Slot Entidad -->
          <template #[`item.Entidad`]="{ item }">
            <span>{{ item.Entidad ?? item.ENTIDAD ?? item.nombre ?? "-" }}</span>
          </template>

          <!-- Slot Uni Org -->
          <template #[`item.UniOrg`]="{ item }">
            <span>{{ item.UniOrg ?? item.UNIORG ?? item.NROGRAL ?? "-" }}</span>
          </template>
        </v-data-table>
      </div>
    </v-row>

    <!-- Diálogo de Confirmación para Bloqueo / Desbloqueo de Cuenta Banco -->
    <v-dialog v-model="mostrarDialogoBloqueo" max-width="580px" persistent>
      <v-card rounded="lg">
        <v-card-title
          class="d-flex align-center py-3 px-4"
          :class="esDesbloqueo ? 'bg-green-lighten-5 text-green-darken-3' : 'bg-warning-lighten-5 text-warning-darken-3'"
        >
          <v-icon
            :icon="esDesbloqueo ? 'mdi-lock-open-check' : 'mdi-shield-lock'"
            class="me-2"
            :color="esDesbloqueo ? 'success' : 'warning'"
          />
          <span class="text-h6 font-weight-bold">
            {{ esDesbloqueo ? "Desbloquear Cuenta Bancaria" : "Bloquear Cuenta Bancaria" }}
          </span>
        </v-card-title>

        <v-card-text class="pa-4">
          <p class="text-body-2 mb-3">
            ¿Está seguro de {{ esDesbloqueo ? "desbloquear" : "bloquear" }} la cuenta bancaria para
            <strong>{{ itemsABloquear.length }} liquidación(es)</strong>
            correspondiente(s) al período <strong>{{ store.periodoString }}</strong>?
          </p>

          <v-alert type="info" variant="tonal" density="compact" class="mb-3 text-caption">
            Procedimiento: <code>{{ spActual }}</code>.
            {{
              esDesbloqueo
                ? "Las liquidaciones desbloqueadas se vuelven a incluir en la acreditación bancaria para el medio indicado."
                : "Las liquidaciones bloqueadas se excluyen de la acreditación bancaria para el medio indicado."
            }}
          </v-alert>

          <!-- Selector de Modo (Ley o Efectivo) -->
          <div class="border rounded pa-3 mb-3 bg-grey-lighten-5">
            <div class="text-caption font-weight-bold text-medium-emphasis mb-1">
              {{ esDesbloqueo ? "Desbloquear" : "Bloquear" }} acreditación de:
            </div>
            <v-radio-group v-model="modoBloqueoEsLey" density="compact" hide-details>
              <v-radio label="Liquidación General / Efectivo (vESLEY = 0)" :value="0" />
              <v-radio label="Cobra Ley Especial (vESLEY = 1)" :value="1" />
              <v-radio label="Según el valor actual de cada registro (Ley / Efectivo)" :value="-1" />
            </v-radio-group>
          </div>

          <!-- Resumen de Cargos a Procesar -->
          <div v-if="itemsABloquear.length > 0" class="text-caption text-medium-emphasis mb-1">
            Liquidaciones a procesar:
          </div>
          <v-list density="compact" class="border rounded pa-0 overflow-y-auto" style="max-height: 180px;">
            <v-list-item
              v-for="item in itemsABloquear"
              :key="item.Orden ?? item.ORDEN ?? item.LIQUIDACIONID"
              density="compact"
              class="border-b"
            >
              <template #prepend>
                <v-icon icon="mdi-account" size="small" class="me-2 text-medium-emphasis" />
              </template>
              <v-list-item-title class="text-caption font-weight-bold">
                Orden #{{ item.Orden ?? item.ORDEN }} — {{ item.Apellido ?? item.APELLIDO }} {{ item.Nombre ?? item.NOMBRE }}
              </v-list-item-title>
              <v-list-item-subtitle class="text-caption">
                CUIL: {{ item.CUIL || item.DOCUMENTO || 'S/D' }} | CBU: {{ item.CBU || 'S/D' }} | Neto: {{ financial(item.Neto ?? item.NETO) }}
              </v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card-text>

        <v-divider />

        <v-card-actions class="pa-3 d-flex justify-end ga-2">
          <v-btn
            variant="outlined"
            color="grey-darken-1"
            :disabled="isBloqueando"
            @click="mostrarDialogoBloqueo = false"
          >
            Cancelar
          </v-btn>
          <v-btn
            :color="esDesbloqueo ? 'success' : 'warning'"
            variant="flat"
            :loading="isBloqueando"
            :prepend-icon="esDesbloqueo ? 'mdi-lock-open-variant' : 'mdi-lock'"
            @click="ejecutarBloqueoCtaBco"
          >
            {{ esDesbloqueo ? "Confirmar Desbloqueo" : "Confirmar Bloqueo" }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<style scoped>
.cursor-pointer {
  cursor: pointer;
}
:deep(.fila-bloqueada) {
  background-color: #ffebee !important;
}
:deep(.fila-bloqueada td:first-child) {
  box-shadow: inset 4px 0 0 #d32f2f;
}
</style>
