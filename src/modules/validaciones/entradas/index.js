import { reglaCbu, esCbuValido } from "./cbu.js";
import { reglaCuil, esCuilValido } from "./cuil.js";
import {
  reglaMontoPositivo,
  reglaMontoNoNegativo,
  reglaPorcentaje,
} from "./importes.js";

export {
  reglaCbu,
  esCbuValido,
  reglaCuil,
  esCuilValido,
  reglaMontoPositivo,
  reglaMontoNoNegativo,
  reglaPorcentaje,
};

export const reglasEntrada = {
  cbu: reglaCbu,
  cuil: reglaCuil,
  montoPositivo: reglaMontoPositivo,
  montoNoNegativo: reglaMontoNoNegativo,
  porcentaje: reglaPorcentaje,
};

