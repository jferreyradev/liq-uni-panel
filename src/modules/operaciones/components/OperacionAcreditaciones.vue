<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useFilterStore } from "@/stores/filterStore";
import { tipoLiq } from "@/utils/tipos";
import { getVto, getFechaToAPIFromMMYYYY, getVtoActual } from "@/utils/formatos";
import { rules } from "@/utils/reglasValidacion";
import { leerDatos, ejecutarSP_SinEspera } from "@/shared/services/apiService";
import { ConfirmacionDialog } from "@/shared/components";
import { ValidacionesDialog } from "@/modules/validaciones";
import { useValidacionPreAcreditacion } from "../composables/useValidacionPreAcreditacion";
import BloqueoLiquidaciones from "./BloqueoLiquidaciones.vue";

const emit = defineEmits(["proceso-iniciado"]);
const router = useRouter();
const store = useFilterStore();

const form = ref(null);
const formValido = ref(false);
const isRunning = ref(false);

const tipoLiqSelected = ref(
  tipoLiq.find((t) => Number(t.value) === Number(store.tipoliq)) || tipoLiq[0]
);
const periodo = ref("");
const adicional = ref(Number(store.nroadi) || 0);
const esLey = ref(Number(store.ley) === 1 ? 1 : 0);

const opcionesLey = [
  { name: "Liquidación General (Ley = 0)", value: 0 },
  { name: "Cobra Ley Especial (Ley = 1)", value: 1 },
];

const mostrarConfirmacion = ref(false);
const alertMensaje = ref("");
const alertTipo = ref("success");
const mostrarAlert = ref(false);

const resumenBloqueos = ref({
  cargos: [],
  total: 0,
  efectivo: 0,
  ley: 0,
  seleccionados: [],
  seleccionadosCount: 0,
  modoBloqueoEsLey: 0,
});

function onBloqueosActualizados(resumen) {
  if (resumen && typeof resumen === "object") {
    resumenBloqueos.value = resumen;
  }
}

const bloqueadosModalidadActual = computed(() => {
  const lista = Array.isArray(resumenBloqueos.value?.cargos) ? resumenBloqueos.value.cargos : [];
  return Number(esLey.value) === 1
    ? lista.filter((c) => c.ley)
    : lista.filter((c) => c.efectivo);
});

const {
  validando: validandoCuentas,
  validado: validacionEjecutada,
  errorConsulta: errorValidacionCuentas,
  ultimaValidacion,
  totalLiquidaciones,
  totalAcreditables,
  totalBloqueadosOmitidos,
  totalCbusInvalidos,
  totalNetosNegativos,
  totalHallazgos,
  resultadosValidacion,
  consienteNetosNegativos,
  cuentasValidas,
  tieneNetosNegativos,
  puedeGenerar: puedeGenerarAcreditacion,
  revalidar: revalidarCuentas,
} = useValidacionPreAcreditacion({
  obtenerContexto: () => ({
    periodo: periodo.value,
    tipoliq: tipoLiqSelected.value?.value ?? 1,
    nroadi: adicional.value,
    esLey: esLey.value,
    clavesBloqueadas: bloqueadosModalidadActual.value.map((c) => c.key),
    serverIdRep: store.serverIdRep,
  }),
});

const mostrarDialogoValidaciones = ref(false);
const codigoReglaDialogo = ref(null);

function abrirDetalleValidaciones(codigo = null) {
  codigoReglaDialogo.value = codigo;
  mostrarDialogoValidaciones.value = true;
}

function obtenerMotivoBloqueoGeneracion() {
  if (validandoCuentas.value) {
    return "Aguarde a que finalice la validación de cuentas bancarias y netos.";
  }
  if (errorValidacionCuentas.value) {
    return `No se pudo completar la validación de cuentas bancarias: ${errorValidacionCuentas.value}`;
  }
  if (!validacionEjecutada.value) {
    return "Debe validar las cuentas bancarias antes de generar la acreditación.";
  }
  if (totalLiquidaciones.value === 0) {
    return `No existen liquidaciones calculadas para el período ${periodo.value} (${tipoLiqSelected.value.name}).`;
  }
  if (totalCbusInvalidos.value > 0) {
    return `No se puede generar la acreditación: existen ${totalCbusInvalidos.value} cuenta(s) bancaria(s) sin CBU o con CBU inválido.`;
  }
  if (tieneNetosNegativos.value && !consienteNetosNegativos.value) {
    return `Existen ${totalNetosNegativos.value} cargo(s) con NETO < 0. Revise el detalle y marque el consentimiento explícito para continuar.`;
  }
  return "";
}

const mensajeConfirmacionAcreditacion = computed(() => {
  const modalidad = Number(esLey.value) === 1 ? "Ley Especial (1)" : "Efectivo (0)";
  const base = `¿Desea generar el archivo de acreditación bancaria para el período ${periodo.value} (${tipoLiqSelected.value.name}, ${modalidad})?`;
  const excluidos = bloqueadosModalidadActual.value;
  const pendientes = resumenBloqueos.value?.seleccionadosCount || 0;
  const extras = [];
  if (tieneNetosNegativos.value && consienteNetosNegativos.value) {
    extras.push(
      `Consentimiento registrado: autoriza continuar existiendo ${totalNetosNegativos.value} cargo(s) con NETO < 0.`
    );
  }
  if (excluidos.length > 0) {
    const detalle = excluidos
      .slice(0, 6)
      .map((c) => `#${c.orden} ${c.apellido}`.trim())
      .join(", ");
    const sufijo = excluidos.length > 6 ? ` y ${excluidos.length - 6} más` : "";
    extras.push(`Cargos bloqueados que quedarán excluidos (${excluidos.length}): ${detalle}${sufijo}.`);
  }
  if (pendientes > 0) {
    extras.push(`Atención: hay ${pendientes} cargo(s) tildado(s) abajo sin confirmar bloqueo todavía.`);
  }
  return extras.length > 0 ? `${base} ${extras.join(" ")}` : base;
});

async function obtieneVtoActual() {
  try {
    const { datos, operacionOk } = await leerDatos("view/periodo", {
      query: { Activo: 1 },
    });
    if (operacionOk && Array.isArray(datos) && datos.length > 0) {
      return getVto(datos[0].PERIODO) || getVtoActual();
    }
  } catch {
    // Fallback
  }
  return getVtoActual();
}

onMounted(async () => {
  periodo.value = await obtieneVtoActual();
});

watch(periodo, (val) => {
  const match = /^(\d{2})\/(\d{4})$/.exec(String(val || "").trim());
  if (match) {
    store.month = match[1];
    store.year = Number(match[2]);
  }
});

watch(
  () => [store.month, store.year],
  ([m, y]) => {
    if (m && y) {
      const next = `${String(Number(m)).padStart(2, "0")}/${y}`;
      if (periodo.value !== next) {
        periodo.value = next;
      }
    }
  }
);

watch(tipoLiqSelected, (val) => {
  if (val && val.value !== undefined) {
    store.tipoliq = Number(val.value);
  }
});

watch(
  () => store.tipoliq,
  (val) => {
    const found = tipoLiq.find((t) => Number(t.value) === Number(val));
    if (found && Number(tipoLiqSelected.value?.value) !== Number(found.value)) {
      tipoLiqSelected.value = found;
    }
  }
);

watch(adicional, (val) => {
  store.nroadi = Number(val) || 0;
});

watch(
  () => store.nroadi,
  (val) => {
    const next = Number(val) || 0;
    if (Number(adicional.value) !== next) {
      adicional.value = next;
    }
  }
);

watch(esLey, (val) => {
  store.ley = Number(val) || 0;
});

watch(
  () => store.ley,
  (val) => {
    const normalizado = Number(val) === 1 ? 1 : 0;
    if (esLey.value !== normalizado) {
      esLey.value = normalizado;
    }
  }
);

async function solicitarConfirmacion() {
  const { valid } = await form.value.validate();
  if (!valid) return;
  if (!puedeGenerarAcreditacion.value) {
    alertTipo.value = totalCbusInvalidos.value > 0 || errorValidacionCuentas.value ? "error" : "warning";
    alertMensaje.value = obtenerMotivoBloqueoGeneracion();
    mostrarAlert.value = true;
    return;
  }
  mostrarConfirmacion.value = true;
}

async function ejecutarAcreditacion() {
  if (!puedeGenerarAcreditacion.value) {
    mostrarConfirmacion.value = false;
    alertTipo.value = totalCbusInvalidos.value > 0 || errorValidacionCuentas.value ? "error" : "warning";
    alertMensaje.value = obtenerMotivoBloqueoGeneracion();
    mostrarAlert.value = true;
    return;
  }

  mostrarConfirmacion.value = false;
  isRunning.value = true;
  mostrarAlert.value = false;

  const payload = {
    vPERIODO: getFechaToAPIFromMMYYYY(periodo.value),
    vIDTIPOLIQ: tipoLiqSelected.value.value,
    vIDGRUPOADI: Number(adicional.value) || 0,
    vLEY: Number(esLey.value) || 0,
  };

  try {
    const { salida, errmsg, estado } = await ejecutarSP_SinEspera("sp/generaArchivoAcred", payload);
    if (salida === 0) {
      alertTipo.value = "success";
      alertMensaje.value = `Generación de archivo de acreditación bancaria iniciada para el período ${periodo.value} (${tipoLiqSelected.value.name}, Ley: ${esLey.value}).`;
      emit("proceso-iniciado", { tipo: "acreditaciones", payload });
    } else {
      alertTipo.value = "error";
      alertMensaje.value =
        errmsg ||
        `No se pudo iniciar la generación del archivo de acreditación en el servidor${estado ? ` (HTTP ${estado})` : ""}.`;
    }
  } catch (err) {
    alertTipo.value = "error";
    alertMensaje.value = err.message || "Error al solicitar la generación de acreditaciones.";
  } finally {
    isRunning.value = false;
    mostrarAlert.value = true;
  }
}
</script>

<template>
  <div>
    <v-card class="elevation-1 border" rounded="lg">
    <v-card-title class="d-flex align-center py-3 px-4 bg-grey-lighten-4 border-b">
      <v-avatar color="primary" size="32" class="me-2 text-white">
        <v-icon icon="mdi-bank-transfer" size="small"></v-icon>
      </v-avatar>
      <div>
        <div class="text-subtitle-1 font-weight-bold">Generación de Archivo de Acreditaciones</div>
        <div class="text-caption text-medium-emphasis">
          Genera el archivo para la acreditación bancaria de haberes netos en formato banco (SP: <code>MOD_EXPORTACION.GENERA_ARCHIVO_ACRED</code>).
        </div>
      </div>
    </v-card-title>

    <v-card-text class="pa-4">
      <v-alert
        v-model="mostrarAlert"
        :type="alertTipo"
        variant="tonal"
        density="comfortable"
        closable
        class="mb-4"
      >
        <div class="d-flex align-center justify-space-between flex-wrap gap-2">
          <span>{{ alertMensaje }}</span>
          <v-btn
            v-if="alertTipo === 'success'"
            variant="text"
            color="primary"
            size="small"
            prepend-icon="mdi-arrow-right"
            @click="router.push('/acredit')"
          >
            Ir a Acreditaciones
          </v-btn>
        </div>
      </v-alert>

      <v-form ref="form" v-model="formValido" @submit.prevent="solicitarConfirmacion">
        <v-row>
          <v-col cols="12" sm="6" md="3">
            <v-text-field
              v-model="periodo"
              label="Período (MM/AAAA)"
              placeholder="MM/AAAA"
              variant="outlined"
              density="compact"
              prepend-inner-icon="mdi-calendar"
              :rules="[
                (v) => !!v || 'Período requerido',
                ...rules.mmyyyy,
                (val) => rules.longitudEntre(val, 6, 7),
              ]"
            ></v-text-field>
          </v-col>

          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="tipoLiqSelected"
              label="Tipo de Liquidación"
              :items="tipoLiq"
              item-title="name"
              item-value="value"
              return-object
              variant="outlined"
              density="compact"
            ></v-select>
          </v-col>

          <v-col cols="12" sm="6" md="3">
            <v-text-field
              v-model="adicional"
              label="Nro. Adicional"
              type="number"
              variant="outlined"
              density="compact"
              :rules="[
                ...rules.number,
                (val) => rules.longitudEntre(val, 1, 2),
              ]"
            ></v-text-field>
          </v-col>

          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="esLey"
              label="Modalidad Ley"
              :items="opcionesLey"
              item-title="name"
              item-value="value"
              variant="outlined"
              density="compact"
            ></v-select>
          </v-col>
        </v-row>

        <v-divider class="my-3"></v-divider>

        <!-- Control obligatorio previo: validación de cuentas bancarias (CBU) y NETO < 0 -->
        <div class="mb-3">
          <div
            v-if="validandoCuentas"
            class="d-flex align-center text-caption text-medium-emphasis py-1"
          >
            <v-progress-circular indeterminate size="16" width="2" color="primary" class="me-2" />
            Validando cuentas bancarias (CBU) y netos negativos para {{ periodo }}...
          </div>

          <v-alert
            v-else-if="errorValidacionCuentas"
            type="error"
            variant="tonal"
            density="compact"
            icon="mdi-shield-alert-outline"
            class="text-caption mb-0"
          >
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div>
                <strong>No se pudieron validar las cuentas bancarias:</strong>
                {{ errorValidacionCuentas }}
              </div>
              <v-btn
                size="x-small"
                color="error"
                variant="flat"
                prepend-icon="mdi-refresh"
                @click="revalidarCuentas"
              >
                Revalidar Cuentas
              </v-btn>
            </div>
          </v-alert>

          <v-alert
            v-else-if="validacionEjecutada && totalLiquidaciones === 0"
            type="warning"
            variant="tonal"
            density="compact"
            icon="mdi-alert-circle-outline"
            class="text-caption mb-0"
          >
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div>
                <strong>Sin liquidaciones calculadas para {{ periodo }} ({{ tipoLiqSelected.name }}):</strong>
                Debe existir una liquidación calculada con cuentas validadas para habilitar la acreditación.
              </div>
              <v-btn
                size="x-small"
                color="warning"
                variant="flat"
                prepend-icon="mdi-refresh"
                @click="revalidarCuentas"
              >
                Revalidar
              </v-btn>
            </div>
          </v-alert>

          <v-alert
            v-else-if="validacionEjecutada && totalCbusInvalidos > 0"
            type="error"
            variant="tonal"
            density="compact"
            icon="mdi-bank-remove"
            class="text-caption mb-0"
          >
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div>
                <strong>Acreditación bloqueada — cuentas sin validar:</strong>
                se detectaron <strong>{{ totalCbusInvalidos }} cargo(s)</strong> acreditable(s) sin CBU o con CBU inválido.
                <span v-if="totalNetosNegativos > 0">
                  Además existen <strong>{{ totalNetosNegativos }} cargo(s) con NETO &lt; 0</strong>.
                </span>
                Corregí los CBU en Agentes o bloqueá los cargos en la tabla de abajo y revalidá.
              </div>
              <div class="d-flex align-center ga-1 flex-wrap">
                <v-btn
                  size="x-small"
                  color="error"
                  variant="flat"
                  prepend-icon="mdi-eye"
                  @click="abrirDetalleValidaciones(null)"
                >
                  Ver Detalle ({{ totalHallazgos }})
                </v-btn>
                <v-btn
                  size="x-small"
                  color="error"
                  variant="outlined"
                  prepend-icon="mdi-refresh"
                  @click="revalidarCuentas"
                >
                  Revalidar
                </v-btn>
              </div>
            </div>
          </v-alert>

          <v-alert
            v-else-if="cuentasValidas && tieneNetosNegativos"
            type="warning"
            variant="tonal"
            density="compact"
            icon="mdi-alert"
            class="text-caption mb-0"
          >
            <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
              <div>
                <strong>Cuentas bancarias (CBU) validadas ({{ totalAcreditables }} acreditables), con advertencia de NETO &lt; 0:</strong>
                se detectaron <strong>{{ totalNetosNegativos }} cargo(s) con importe neto negativo</strong>.
                Para continuar sin corregirlos debés otorgar consentimiento explícito.
              </div>
              <div class="d-flex align-center ga-1 flex-wrap">
                <v-btn
                  size="x-small"
                  color="warning"
                  variant="flat"
                  prepend-icon="mdi-eye"
                  @click="abrirDetalleValidaciones('VAL-001')"
                >
                  Ver Netos Negativos ({{ totalNetosNegativos }})
                </v-btn>
                <v-btn
                  size="x-small"
                  color="warning"
                  variant="outlined"
                  prepend-icon="mdi-refresh"
                  @click="revalidarCuentas"
                >
                  Revalidar
                </v-btn>
              </div>
            </div>
            <v-checkbox
              v-model="consienteNetosNegativos"
              density="compact"
              hide-details
              color="warning"
              class="mt-1"
              :label="`Confirmo que revisé los ${totalNetosNegativos} cargo(s) con NETO < 0 y autorizo generar la acreditación de todas formas`"
            />
          </v-alert>

          <v-alert
            v-else-if="cuentasValidas"
            type="success"
            variant="tonal"
            density="compact"
            icon="mdi-shield-check"
            class="text-caption mb-0"
          >
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div>
                <strong>Cuentas bancarias y netos validados:</strong>
                {{ totalAcreditables }} cargo(s) acreditable(s) con CBU válido · 0 netos negativos
                <span v-if="totalBloqueadosOmitidos > 0">
                  · {{ totalBloqueadosOmitidos }} bloqueado(s) excluido(s)
                </span>
                <span v-if="ultimaValidacion" class="text-medium-emphasis ms-1">
                  ({{ ultimaValidacion.toLocaleTimeString() }})
                </span>
              </div>
              <v-btn
                size="x-small"
                color="success"
                variant="outlined"
                prepend-icon="mdi-refresh"
                @click="revalidarCuentas"
              >
                Revalidar
              </v-btn>
            </div>
          </v-alert>
        </div>

        <!-- Aviso previo a generar: cargos bloqueados y/o pendientes de confirmar bloqueo -->
        <v-alert
          v-if="resumenBloqueos.seleccionadosCount > 0"
          type="warning"
          variant="tonal"
          density="compact"
          icon="mdi-lock-clock"
          class="mb-3 text-caption"
        >
          <strong>Pendiente de confirmar bloqueo:</strong> tenés
          <strong>{{ resumenBloqueos.seleccionadosCount }} cargo(s)</strong> tildado(s) en la tabla de abajo que todavía no fueron bloqueados. Confirmá el bloqueo antes de generar si querés excluirlos.
        </v-alert>

        <v-alert
          v-if="bloqueadosModalidadActual.length > 0"
          type="error"
          variant="tonal"
          density="compact"
          icon="mdi-lock-alert"
          class="mb-3 text-caption"
        >
          <div class="font-weight-bold mb-1">
            Se excluirán {{ bloqueadosModalidadActual.length }} cargo(s) bloqueado(s) al generar esta acreditación
            ({{ Number(esLey) === 1 ? 'Ley Especial = 1' : 'Efectivo = 0' }}):
          </div>
          <div class="d-flex flex-wrap ga-1">
            <v-chip
              v-for="c in bloqueadosModalidadActual.slice(0, 12)"
              :key="c.key"
              size="x-small"
              color="error"
              variant="flat"
            >
              Rep {{ c.rep }} · #{{ c.orden }} {{ c.apellido }} {{ c.nombre }}
            </v-chip>
            <v-chip v-if="bloqueadosModalidadActual.length > 12" size="x-small" color="error" variant="outlined">
              +{{ bloqueadosModalidadActual.length - 12 }} más
            </v-chip>
          </div>
        </v-alert>

        <div class="d-flex justify-space-between align-center flex-wrap ga-2">
          <div class="text-caption text-medium-emphasis">
            <v-icon icon="mdi-information-outline" size="small" class="me-1"></v-icon>
            Invoca <code>sp/generaArchivoAcred</code> con <code>[vPERIODO, vIDTIPOLIQ, vIDGRUPOADI, vLEY]</code>.
          </div>

          <div class="d-flex align-center ga-2">
            <v-btn
              variant="outlined"
              color="primary"
              prepend-icon="mdi-bank-transfer"
              @click="router.push('/acredit')"
            >
              Ver Acreditaciones
            </v-btn>

            <v-btn
              color="primary"
              prepend-icon="mdi-bank-transfer-out"
              :loading="isRunning"
              :disabled="isRunning || validandoCuentas || !puedeGenerarAcreditacion"
              @click="solicitarConfirmacion"
            >
              Generar Acreditaciones
            </v-btn>
          </div>
        </div>
      </v-form>
    </v-card-text>

    <!-- Diálogo de Confirmación -->
    <v-dialog v-model="mostrarConfirmacion" max-width="560px">
      <ConfirmacionDialog
        titulo="Confirmar Generación de Acreditaciones"
        :mensaje="mensajeConfirmacionAcreditacion"
        :cerrar="() => (mostrarConfirmacion = false)"
        :aceptar="ejecutarAcreditacion"
      />
    </v-dialog>

    <!-- Diálogo de Detalle de Validación de Cuentas y Netos Negativos -->
    <ValidacionesDialog
      v-model="mostrarDialogoValidaciones"
      :resultados="resultadosValidacion"
      :codigo-regla-filtrada="codigoReglaDialogo"
    />
    </v-card>

    <!-- Bloqueo de Liquidaciones para Acreditación Bancaria -->
    <BloqueoLiquidaciones class="mt-4" @bloqueos-actualizados="onBloqueosActualizados" />
  </div>
</template>
