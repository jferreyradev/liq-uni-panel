<script setup>
import { ref, computed } from "vue";
import { getFechaToAPIFromDDMMYYYY, getFechaDMY } from "@/utils/formatos";
import { rules } from "@/utils/reglasValidacion";
import {
  tiposEmpleo,
  tipoLiq,
  tiposOS,
  estadosCargo,
  sitRev,
  getObjetList,
} from "@/utils/tipos";
import { getReparticionesMunicipio } from "@/config/tenants";
import { useFilterStore } from "@/stores/filterStore";
import { useTenantStore } from "@/stores/tenantStore";
import { useEndPoints } from "@/composables/useEndPoints";

const filterStore = useFilterStore();
const tenantStore = useTenantStore();
const { activeEnvironment } = useEndPoints();

const props = defineProps(["Registro", "cerrar", "funcion", "soloLectura"]);
let registroOrigen = props.Registro;
let registroActual = ref({});
const soloLectura = props.soloLectura;

const form = ref(null);
const formOK = ref(false);

const fechaBaja = ref(null);
const vtoEscalafon = ref(null);

const reparticionesOpciones = computed(() =>
  getReparticionesMunicipio({
    serverConfig: filterStore.serverConfig,
    activeEnvironment: activeEnvironment.value,
    activeTenant: tenantStore.activeTenant,
    includeAll: false,
    extraRepId: registroOrigen?.REPARTICIONID,
  })
);

const reparticionSelected = ref(reparticionesOpciones.value[0] || null);
const tipoEmpleoSelected = ref(tiposEmpleo[0]);
const tipoLiqSelected = ref(tipoLiq[0]);
const tipoOSSelected = ref(tiposOS[0]);
const estadoCargoSelected = ref(estadosCargo[0]);
const sitRevSelect = ref(sitRev[0]);
const salario = ref(false);
const observacion = ref("");
const esEdicion = ref(false);

const registroVacio = ref({
  PERSONAID: 0,
  ORDEN: 0,
  AFILIADO: 0,
  ANTIGUEDAD: 0,
  CATEGORIA: 0,
  SALARIO: 0,
  ID: 0,
});

if (registroOrigen) {
  registroActual.value = { ...registroOrigen };
  fechaBaja.value = getFechaDMY(registroActual.value.FECHABAJA);
  vtoEscalafon.value = getFechaDMY(registroActual.value.VTOESCALAFON);
  reparticionSelected.value = getObjetList(
    reparticionesOpciones.value,
    registroOrigen.REPARTICIONID,
  );
  tipoEmpleoSelected.value = getObjetList(
    tiposEmpleo,
    registroOrigen.TIPOEMPLEOID,
  );
  sitRevSelect.value = getObjetList(sitRev, registroOrigen.SITUACIONREVISTAID);
  estadoCargoSelected.value = getObjetList(
    estadosCargo,
    registroOrigen.ESTADOCARGOID,
  );
  tipoOSSelected.value = getObjetList(tiposOS, registroOrigen.TIPOOBRASOCIALID);
  tipoLiqSelected.value = getObjetList(
    tipoLiq,
    registroOrigen.TIPOLIQUIDACIONID,
  );
  salario.value = registroOrigen.SALARIO === 1;
  observacion.value = registroOrigen.OBSERVACION ?? registroOrigen.Observacion ?? registroOrigen.observacion ?? "";
  esEdicion.value = Boolean(registroOrigen.ID && registroOrigen.ID !== 0);
} else {
  registroActual.value = registroVacio.value;
  observacion.value = "";
  esEdicion.value = false;
}

const mostrarAlert = ref(false);
const isSaving = ref(false);

let mensajeError = ref("");

async function grabaRegistro() {
  const isValid = await form.value.validate();
  const valid = typeof isValid === "object" && isValid !== null ? isValid.valid : isValid;

  if (!valid || formOK.value === false) {
    return;
  }
  mostrarAlert.value = false;
  if (!validarRegistro()) {
    mostrarAlert.value = true;
    return;
  }

  let fecBaja = "";
  if (fechaBaja.value !== null && fechaBaja.value !== undefined) {
    if (String(fechaBaja.value).trim().length > 0)
      fecBaja = getFechaToAPIFromDDMMYYYY(fechaBaja.value);
  }

  let vtoEsc = "";
  if (vtoEscalafon.value !== null && vtoEscalafon.value !== undefined) {
    if (String(vtoEscalafon.value).trim().length > 0)
      vtoEsc = getFechaToAPIFromDDMMYYYY(vtoEscalafon.value);
  }

  const getVal = (item) => (typeof item === "object" && item !== null ? item.value : item);

  let registroGrabar = {
    vIDREP: getVal(reparticionSelected.value),
    vORDEN: registroActual.value.ORDEN,
    vAFILIADO: registroActual.value.AFILIADO,
    vANTIG: registroActual.value.ANTIGUEDAD,
    vVTOESC: vtoEsc || null,
    vIDTE: getVal(tipoEmpleoSelected.value),
    vIDSITREV: getVal(sitRevSelect.value),
    vIDTIPOOS: getVal(tipoOSSelected.value),
    vCATEGORIA: registroActual.value.CATEGORIA,
    vIDTIPOLIQ: getVal(tipoLiqSelected.value),
    vIDESTADOCARGO: getVal(estadoCargoSelected.value),
    vFECHABAJA: fecBaja || null,
    vOBSERVACION: observacion.value ? String(observacion.value).trim() : "",
  };
  if (registroActual.value.ID && registroActual.value.ID !== 0) {
    registroGrabar = {
      vIDCARGO: registroActual.value.ID,
      ...registroGrabar,
    };
  }

  isSaving.value = true;
  try {
    let resultado = await props.funcion(registroGrabar, registroActual.value.ID || 0);

    if (resultado === null) {
      props.cerrar();
    } else {
      mensajeError.value = resultado;
      mostrarAlert.value = true;
    }
  } catch (err) {
    console.error("Error en grabaRegistro Cargo:", err);
    mensajeError.value = err.message || "Error al grabar cargo";
    mostrarAlert.value = true;
  } finally {
    isSaving.value = false;
  }
}

function validarRegistro() {
  return true;
}
</script>

<template>
  <v-container>
    <v-card :loading="isSaving">
      <v-progress-linear v-if="isSaving" indeterminate color="primary"></v-progress-linear>
      <v-form ref="form" v-model="formOK">
        <v-card-title>Detalle del Cargo</v-card-title>
        <v-card-subtitle>
          {{ registroActual.ID == 0 ? "Agregar " : "Datos del Cargo" }}
        </v-card-subtitle>
        <v-alert
          v-model="mostrarAlert"
          border="start"
          close-label="Close Alert"
          color="error"
          icon="$error"
          closable
        >
          {{ mensajeError }}
        </v-alert>
        <v-card-text>
          <v-container style="height: 60vh; overflow-y: scroll">
            <v-row>
              <v-col cols="4">
                <v-text-field
                  v-model="registroActual.PERSONADOCUMENTO"
                  hide-details="auto"
                  label="DNI"
                  readonly
                ></v-text-field>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="registroActual.PERSONAAPELLIDO"
                  hide-details="auto"
                  label="Apellido"
                  lazy-validation
                  readonly
                ></v-text-field>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="registroActual.PERSONANOMBRE"
                  hide-details="auto"
                  label="Nombre"
                  lazy-validation
                  readonly
                ></v-text-field>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="6">
                <v-select
                  v-model="reparticionSelected"
                  label="Reparticion"
                  :items="reparticionesOpciones"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                >
                </v-select>
              </v-col>
              <v-col cols="3">
                <v-text-field
                  v-model="registroActual.ORDEN"
                  hide-details="auto"
                  label="Orden"
                  lazy-validation
                  :rules="[
                    (val) => rules.longitudEntre(val, 1, 7),
                    rules.number,
                  ]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
              <v-col cols="3">
                <v-text-field
                  v-model="registroActual.AFILIADO"
                  hide-details="auto"
                  label="Afiliado"
                  lazy-validation
                  :rules="[
                    (val) => rules.longitudEntre(val, 1, 7),
                    rules.number,
                  ]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="4">
                <v-select
                  v-model="tipoEmpleoSelected"
                  label="Tipo Empleo"
                  :items="tiposEmpleo"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                  :disabled="soloLectura || esEdicion"
                  :messages="esEdicion ? 'No se permite modificar el tipo de empleo' : ''"
                >
                </v-select>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="vtoEscalafon"
                  hide-details="auto"
                  label="Vto. Escalafón"
                  lazy-validation
                  :rules="[...rules.ddmmyyyy]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="registroActual.ANTIGUEDAD"
                  hide-details="auto"
                  label="Antigüedad"
                  lazy-validation
                  :rules="[
                    (val) => rules.longitudEntre(val, 1, 2),
                    rules.number,
                  ]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="4">
                <v-select
                  v-model="sitRevSelect"
                  label="Sit. Revista"
                  :items="sitRev"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                >
                </v-select>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="registroActual.CATEGORIA"
                  hide-details="auto"
                  label="Categoría"
                  lazy-validation
                  :rules="[
                    (val) => rules.longitudEntre(val, 1, 2),
                    rules.number,
                  ]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
              <v-col cols="4">
                <v-text-field
                  v-model="fechaBaja"
                  hide-details="auto"
                  label="Fecha Baja"
                  lazy-validation
                  :rules="[...rules.ddmmyyyy]"
                  :readonly="soloLectura"
                ></v-text-field>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="4">
                <v-select
                  v-model="estadoCargoSelected"
                  label="Estado Cargo"
                  :items="estadosCargo"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                >
                </v-select>
              </v-col>
              <v-col cols="4">
                <v-select
                  v-model="tipoOSSelected"
                  label="Tipo OS"
                  :items="tiposOS"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                >
                </v-select>
              </v-col>
              <v-col cols="4">
                <v-select
                  v-model="tipoLiqSelected"
                  label="Tipo Liq."
                  :items="tipoLiq"
                  item-title="name"
                  item-value="value"
                  return-object
                  :readonly="soloLectura"
                  :disabled="soloLectura || esEdicion"
                  :messages="esEdicion ? 'No se permite modificar el tipo de liquidación' : ''"
                >
                </v-select>
              </v-col>
            </v-row>
            <v-row>
              <v-col cols="4">
                <v-checkbox
                  v-model="salario"
                  color="primary"
                  label="Salario"
                  hide-details
                  readonly
                ></v-checkbox>
              </v-col>
              <v-col cols="8">
                <v-textarea
                  v-model="observacion"
                  label="Observación"
                  rows="2"
                  auto-grow
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                  :readonly="soloLectura"
                  placeholder="Observaciones adicionales sobre el cargo"
                ></v-textarea>
              </v-col>
            </v-row>
          </v-container>
        </v-card-text>
        <v-card-actions class="d-flex justify-end">
          <v-btn
            v-if="!soloLectura"
            color="primary"
            elevation="3"
            outlined
            value="grabar"
            :loading="isSaving"
            :disabled="isSaving"
            @click="grabaRegistro()"
            >Grabar</v-btn
          >
          <v-btn
            color="error"
            elevation="3"
            outlined
            :disabled="isSaving"
            @click="cerrar()"
            >Cerrar</v-btn
          >
        </v-card-actions>
      </v-form>
    </v-card>
  </v-container>
</template>
