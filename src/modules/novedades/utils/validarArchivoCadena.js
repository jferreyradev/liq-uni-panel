/**
 * Valida y parsea un archivo de novedades delimitado por punto y coma (;)
 * replicando exactamente la estructura SQL sobre TMP_CADENA:
 *
 *   1. id        -> TO_NUMBER(campo 1)
 *   2. cela      -> campo 2
 *   3. cuil      -> campo 3
 *   4. apellido  -> primera palabra de campo 4
 *      nombre    -> resto de palabras de campo 4
 *   5. cod       -> campo 5
 *   6. subcod    -> campo 6
 *   7. vto       -> campo 7 (YYYYMM)
 *   8. per       -> campo 8 (YYYYMM)
 *   9. imp       -> CASE WHEN TO_NUMBER(campo 9) = 99999999999 THEN 1 ELSE TO_NUMBER(campo 9)/100 END
 *  10. cuota     -> campo 10
 *  --  estado    -> 4 (fijo)
 */

const EXPECTED_FIELDS = 10
const SPECIAL_IMP_RAW = 99999999999

function isValidYYYYMM(value) {
  if (!/^\d{6}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6))
  return year >= 1900 && year <= 2100 && month >= 1 && month <= 12
}

/**
 * Valida y parsea una única línea del archivo.
 * @param {string} rawLine
 * @param {number} lineNumber (1-based)
 */
export function validarLineaCadena(rawLine, lineNumber) {
  const errores = []
  const advertencias = []
  const linea = String(rawLine ?? '')

  if (!linea.includes(';')) {
    return {
      linea: lineNumber,
      valida: false,
      errores: ['La línea no contiene el separador ";" (se esperaban 10 campos separados por ";").'],
      advertencias: [],
      raw: linea,
      registro: null
    }
  }

  const partesRaw = linea.split(';')
  // Permitir ';' final opcional solo si no rompe el conteo (ej. "a;b;...;10;")
  const partes =
    partesRaw.length === EXPECTED_FIELDS + 1 && partesRaw[EXPECTED_FIELDS].trim() === ''
      ? partesRaw.slice(0, EXPECTED_FIELDS)
      : partesRaw

  if (partes.length !== EXPECTED_FIELDS) {
    return {
      linea: lineNumber,
      valida: false,
      errores: [
        `Cantidad de campos incorrecta: se esperaban ${EXPECTED_FIELDS} campos separados por ";" y se encontraron ${partes.length}.`
      ],
      advertencias: [],
      raw: linea,
      registro: null
    }
  }

  const trimmed = partes.map((p) => p.trim())

  // En Oracle REGEXP_SUBSTR(cadena, '[^;]+', 1, n) salta campos vacíos y desplaza columnas
  const emptyIndices = []
  trimmed.forEach((val, idx) => {
    if (val.length === 0) emptyIndices.push(idx + 1)
  })
  if (emptyIndices.length > 0) {
    errores.push(
      `Campos vacíos en posición ${emptyIndices.join(', ')} (en Oracle "[^;]+" desplazaría las columnas).`
    )
  }

  const [idRaw, cela, cuil, nombreCompleto, cod, subcod, vto, per, impRaw, cuota] = trimmed

  // 1. id -> TO_NUMBER
  let idNum = null
  if (idRaw) {
    if (!/^\d+$/.test(idRaw)) {
      errores.push(`Campo 1 (ID) inválido: "${idRaw}" debe ser numérico (TO_NUMBER).`)
    } else {
      idNum = Number(idRaw)
    }
  }

  // 2. cela
  if (cela && !/^[A-Za-z0-9]+$/.test(cela)) {
    errores.push(`Campo 2 (CELA) contiene caracteres inválidos: "${cela}".`)
  }

  // 3. cuil
  if (cuil) {
    if (!/^\d+$/.test(cuil)) {
      errores.push(`Campo 3 (CUIL) debe contener solo dígitos: "${cuil}".`)
    } else if (cuil.length !== 11) {
      errores.push(`Campo 3 (CUIL) debe tener 11 dígitos (tiene ${cuil.length}: "${cuil}").`)
    }
  }

  // 4. apellido + nombre
  let apellido = ''
  let nombre = ''
  if (nombreCompleto) {
    const matchApellido = nombreCompleto.match(/^\S+/)
    const matchNombre = nombreCompleto.match(/^\S+\s+(.*)/)
    apellido = matchApellido ? matchApellido[0].trim() : ''
    nombre = matchNombre ? matchNombre[1].trim() : ''
    if (!nombre) {
      advertencias.push(`Campo 4 ("${nombreCompleto}") tiene una sola palabra: el campo nombre quedará vacío.`)
    }
  }

  // 5. cod
  if (cod && !/^\d+$/.test(cod)) {
    errores.push(`Campo 5 (COD) debe ser numérico: "${cod}".`)
  }

  // 6. subcod
  if (subcod && !/^\d+$/.test(subcod)) {
    errores.push(`Campo 6 (SUBCOD) debe ser numérico: "${subcod}".`)
  }

  // 7. vto (YYYYMM)
  if (vto && !isValidYYYYMM(vto)) {
    errores.push(`Campo 7 (VTO) inválido: "${vto}" debe tener formato numérico AAAAMM (ej. 202610).`)
  }

  // 8. per (YYYYMM)
  if (per && !isValidYYYYMM(per)) {
    errores.push(`Campo 8 (PER) inválido: "${per}" debe tener formato numérico AAAAMM (ej. 202611).`)
  }

  // 9. imp -> TO_NUMBER (99999999999 => 1, sino / 100)
  let imp = null
  let esImporteEspecial = false
  if (impRaw) {
    if (!/^-?\d+$/.test(impRaw)) {
      errores.push(`Campo 9 (IMP) inválido: "${impRaw}" debe ser numérico entero (TO_NUMBER).`)
    } else {
      const impNum = Number(impRaw)
      if (!Number.isFinite(impNum)) {
        errores.push(`Campo 9 (IMP) fuera de rango numérico: "${impRaw}".`)
      } else if (impNum === SPECIAL_IMP_RAW) {
        imp = 1
        esImporteEspecial = true
      } else {
        imp = impNum / 100
      }
    }
  }

  // 10. cuota
  if (cuota && !/^\d+$/.test(cuota)) {
    errores.push(`Campo 10 (CUOTA) debe ser numérico: "${cuota}".`)
  }

  const valida = errores.length === 0

  return {
    linea: lineNumber,
    valida,
    errores,
    advertencias,
    raw: linea,
    registro: valida
      ? {
          linea: lineNumber,
          id: idNum,
          cela,
          cuil,
          apellido,
          nombre,
          cod,
          subcod,
          vto,
          per,
          imp,
          esImporteEspecial,
          cuota,
          estado: 4
        }
      : null
  }
}

/**
 * Valida un arreglo completo de líneas de un archivo de novedades.
 * @param {string[]} lines
 */
export function validarArchivoCadena(lines = []) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return {
      esValido: false,
      totalLineas: 0,
      validasCount: 0,
      invalidasCount: 0,
      advertenciasCount: 0,
      totalImporte: 0,
      registrosValidos: [],
      erroresPorLinea: [],
      advertenciasPorLinea: []
    }
  }

  const registrosValidos = []
  const erroresPorLinea = []
  const advertenciasPorLinea = []
  let totalImporte = 0

  lines.forEach((line, idx) => {
    const res = validarLineaCadena(line, idx + 1)
    if (res.valida) {
      registrosValidos.push(res.registro)
      totalImporte += Number(res.registro.imp || 0)
    } else {
      erroresPorLinea.push({
        linea: res.linea,
        errores: res.errores,
        raw: res.raw
      })
    }
    if (res.advertencias.length > 0) {
      advertenciasPorLinea.push({
        linea: res.linea,
        advertencias: res.advertencias,
        raw: res.raw
      })
    }
  })

  return {
    esValido: erroresPorLinea.length === 0 && registrosValidos.length > 0,
    totalLineas: lines.length,
    validasCount: registrosValidos.length,
    invalidasCount: erroresPorLinea.length,
    advertenciasCount: advertenciasPorLinea.length,
    totalImporte: Math.round(totalImporte * 100) / 100,
    registrosValidos,
    erroresPorLinea,
    advertenciasPorLinea
  }
}
