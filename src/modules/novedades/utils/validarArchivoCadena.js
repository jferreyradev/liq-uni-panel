/**
 * Valida y descompone un archivo de novedades IPSST / TMP_CADENA replicando
 * los dos formatos de `ipsst_carga.sql` para insertar en `TMP_IPSST_CARGA`:
 *
 * FORMATO A — Delimitado por punto y coma (`;`, 10 campos):
 *   1. id        -> TO_NUMBER(campo 1)
 *   2. cela      -> campo 2
 *   3. cuil      -> campo 3
 *   4. apellido  -> 1ª palabra de campo 4
 *      nombre    -> resto de campo 4
 *   5. cod       -> campo 5
 *   6. subcod    -> campo 6
 *   7. vto       -> campo 7 (AAAAMM)
 *   8. per       -> campo 8 (AAAAMM o 000000)
 *   9. importe   -> 99999999999 => 1, sino TO_NUMBER(campo 9) / 100
 *  10. codigo_extra (cuota) -> campo 10
 *  --  estado    -> 4 (fijo)
 *
 * FORMATO B — Ancho fijo posicional IPSST (81 caracteres, ej. 004626.11):
 *   id           -> rownum (número de fila 1..N)
 *   cela         -> SUBSTR(cadena, 1, 4)   [0..4]
 *   cuil         -> SUBSTR(cadena, 5, 11)  [4..15]
 *   apellido/nom -> SUBSTR(cadena, 16, 35) [15..50]
 *   cod          -> SUBSTR(cadena, 51, 3)  [50..53]
 *   subcod       -> SUBSTR(cadena, 54, 3)  [53..56]
 *   vto          -> SUBSTR(cadena, 57, 6)  [56..62]
 *   per          -> SUBSTR(cadena, 63, 6)  [62..68] (AAAAMM o 000000)
 *   importe      -> SUBSTR(cadena, 69, 11) [68..79] (99999999999 => 1, sino /100)
 *   codigo_extra -> SUBSTR(cadena, 80, 2)  [79..81]
 *   estado       -> 4 (fijo)
 */

const EXPECTED_DELIMITED_FIELDS = 10
const MIN_FIXED_WIDTH = 81
const SPECIAL_IMP_RAW = 99999999999

function isValidYYYYMM(value, allowZeros = false) {
  if (allowZeros && value === '000000') return true
  if (!/^\d{6}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6))
  return year >= 1900 && year <= 2100 && month >= 1 && month <= 12
}

/**
 * Detecta automáticamente si el archivo es delimitado por ';' o ancho fijo (81 chars).
 */
export function detectarFormatoArchivo(lines = []) {
  const sample = (Array.isArray(lines) ? lines : []).find((l) => String(l || '').trim().length > 0)
  if (!sample) return 'delimitado'
  if (String(sample).includes(';')) return 'delimitado'
  if (String(sample).length >= MIN_FIXED_WIDTH) return 'ancho_fijo'
  return 'delimitado'
}

function validarCamposComunes({
  lineNumber,
  rawLine,
  idRaw,
  cela,
  cuil,
  nombreCompleto,
  cod,
  subcod,
  vto,
  per,
  impRaw,
  cuota,
  erroresPrevios = []
}) {
  const errores = [...erroresPrevios]
  const advertencias = []

  // 1. id -> TO_NUMBER
  let idNum = null
  if (!idRaw) {
    errores.push('Campo 1 (ID) está vacío.')
  } else if (!/^\d+$/.test(idRaw)) {
    errores.push(`Campo 1 (ID) inválido: "${idRaw}" debe ser numérico (TO_NUMBER).`)
  } else {
    idNum = Number(idRaw)
  }

  // 2. cela
  if (!cela) {
    errores.push('Campo 2 (CELA) está vacío.')
  } else if (!/^[A-Za-z0-9]+$/.test(cela)) {
    errores.push(`Campo 2 (CELA) contiene caracteres inválidos: "${cela}".`)
  }

  // 3. cuil
  if (!cuil) {
    errores.push('Campo 3 (CUIL) está vacío.')
  } else if (!/^\d+$/.test(cuil)) {
    errores.push(`Campo 3 (CUIL) debe contener solo dígitos: "${cuil}".`)
  } else if (cuil.length !== 11) {
    errores.push(`Campo 3 (CUIL) debe tener 11 dígitos (tiene ${cuil.length}: "${cuil}").`)
  }

  // 4. apellido + nombre
  let apellido = ''
  let nombre = ''
  if (!nombreCompleto) {
    errores.push('Campo 4 (APELLIDO / NOMBRE) está vacío.')
  } else {
    const matchApellido = nombreCompleto.match(/^\S+/)
    const matchNombre = nombreCompleto.match(/^\S+\s+(.*)/)
    apellido = matchApellido ? matchApellido[0].trim() : ''
    nombre = matchNombre ? matchNombre[1].trim() : ''
    if (!nombre) {
      advertencias.push(`Campo 4 ("${nombreCompleto}") tiene una sola palabra: el campo NOMBRE quedará vacío.`)
    }
  }

  // 5. cod
  if (!cod) {
    errores.push('Campo 5 (COD) está vacío.')
  } else if (!/^\d+$/.test(cod)) {
    errores.push(`Campo 5 (COD) debe ser numérico: "${cod}".`)
  }

  // 6. subcod
  if (!subcod) {
    errores.push('Campo 6 (SUBCOD) está vacío.')
  } else if (!/^\d+$/.test(subcod)) {
    errores.push(`Campo 6 (SUBCOD) debe ser numérico: "${subcod}".`)
  }

  // 7. vto (AAAAMM)
  if (!vto) {
    errores.push('Campo 7 (VTO) está vacío.')
  } else if (!isValidYYYYMM(vto, false)) {
    errores.push(`Campo 7 (VTO) inválido: "${vto}" debe tener formato numérico AAAAMM (ej. 202610).`)
  }

  // 8. per (AAAAMM o 000000)
  if (!per) {
    errores.push('Campo 8 (PER) está vacío.')
  } else if (!isValidYYYYMM(per, true)) {
    errores.push(`Campo 8 (PER) inválido: "${per}" debe ser AAAAMM o "000000".`)
  }

  // 9. imp -> TO_NUMBER (99999999999 => 1, sino / 100)
  let imp = null
  let esImporteEspecial = false
  if (!impRaw) {
    errores.push('Campo 9 (IMPORTE) está vacío.')
  } else if (!/^-?\d+$/.test(impRaw)) {
    errores.push(`Campo 9 (IMPORTE) inválido: "${impRaw}" debe ser numérico entero (TO_NUMBER).`)
  } else {
    const impNum = Number(impRaw)
    if (!Number.isFinite(impNum)) {
      errores.push(`Campo 9 (IMPORTE) fuera de rango numérico: "${impRaw}".`)
    } else if (impNum === SPECIAL_IMP_RAW) {
      imp = 1
      esImporteEspecial = true
    } else {
      imp = impNum / 100
    }
  }

  // 10. cuota / codigo_extra
  if (!cuota) {
    errores.push('Campo 10 (CUOTA / CODIGO_EXTRA) está vacío.')
  } else if (!/^\d+$/.test(cuota)) {
    errores.push(`Campo 10 (CUOTA / CODIGO_EXTRA) debe ser numérico: "${cuota}".`)
  }

  const valida = errores.length === 0

  return {
    linea: lineNumber,
    valida,
    errores,
    advertencias,
    raw: rawLine,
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
          importe: String(imp),
          esImporteEspecial,
          cuota,
          codigo_extra: cuota,
          estado: 4
        }
      : null
  }
}

/**
 * Valida y descompone una única línea en el formato indicado ('auto' | 'delimitado' | 'ancho_fijo').
 */
export function validarLineaCadena(rawLine, lineNumber, formato = 'auto') {
  const linea = String(rawLine ?? '')
  const fmt =
    formato === 'auto'
      ? linea.includes(';')
        ? 'delimitado'
        : linea.length >= MIN_FIXED_WIDTH
          ? 'ancho_fijo'
          : 'delimitado'
      : formato

  if (fmt === 'ancho_fijo') {
    if (linea.length < MIN_FIXED_WIDTH) {
      return {
        linea: lineNumber,
        valida: false,
        errores: [
          `Longitud insuficiente para formato ancho fijo IPSST: se esperaban al menos ${MIN_FIXED_WIDTH} caracteres y tiene ${linea.length}.`
        ],
        advertencias: [],
        raw: linea,
        registro: null
      }
    }

    return validarCamposComunes({
      lineNumber,
      rawLine: linea,
      idRaw: String(lineNumber),
      cela: linea.slice(0, 4).trim(),
      cuil: linea.slice(4, 15).trim(),
      nombreCompleto: linea.slice(15, 50).trim(),
      cod: linea.slice(50, 53).trim(),
      subcod: linea.slice(53, 56).trim(),
      vto: linea.slice(56, 62).trim(),
      per: linea.slice(62, 68).trim(),
      impRaw: linea.slice(68, 79).trim(),
      cuota: linea.slice(79, 81).trim()
    })
  }

  // Formato delimitado por ';'
  if (!linea.includes(';')) {
    return {
      linea: lineNumber,
      valida: false,
      errores: [
        `La línea no contiene el separador ";" (ni tiene ${MIN_FIXED_WIDTH}+ caracteres para formato ancho fijo IPSST).`
      ],
      advertencias: [],
      raw: linea,
      registro: null
    }
  }

  const partesRaw = linea.split(';')
  const partes =
    partesRaw.length === EXPECTED_DELIMITED_FIELDS + 1 &&
    partesRaw[EXPECTED_DELIMITED_FIELDS].trim() === ''
      ? partesRaw.slice(0, EXPECTED_DELIMITED_FIELDS)
      : partesRaw

  if (partes.length !== EXPECTED_DELIMITED_FIELDS) {
    return {
      linea: lineNumber,
      valida: false,
      errores: [
        `Cantidad de campos incorrecta: se esperaban ${EXPECTED_DELIMITED_FIELDS} campos separados por ";" y se encontraron ${partes.length}.`
      ],
      advertencias: [],
      raw: linea,
      registro: null
    }
  }

  const trimmed = partes.map((p) => p.trim())
  const emptyIndices = []
  trimmed.forEach((val, idx) => {
    if (val.length === 0) emptyIndices.push(idx + 1)
  })
  const erroresPrevios =
    emptyIndices.length > 0
      ? [
          `Campos vacíos en posición ${emptyIndices.join(', ')} (en Oracle "[^;]+" desplazaría las columnas).`
        ]
      : []

  const [idRaw, cela, cuil, nombreCompleto, cod, subcod, vto, per, impRaw, cuota] = trimmed

  return validarCamposComunes({
    lineNumber,
    rawLine: linea,
    idRaw,
    cela,
    cuil,
    nombreCompleto,
    cod,
    subcod,
    vto,
    per,
    impRaw,
    cuota,
    erroresPrevios
  })
}

/**
 * Valida y descompone un archivo completo en registros listos para insertar en TMP_IPSST_CARGA.
 * @param {string[]} lines
 * @param {'auto'|'delimitado'|'ancho_fijo'} formato
 */
export function validarArchivoCadena(lines = [], formato = 'auto') {
  if (!Array.isArray(lines) || lines.length === 0) {
    return {
      esValido: false,
      formatoDetectado: 'delimitado',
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

  const formatoResuelto = formato === 'auto' ? detectarFormatoArchivo(lines) : formato
  const registrosValidos = []
  const erroresPorLinea = []
  const advertenciasPorLinea = []
  const seenIds = new Set()
  let totalImporte = 0

  lines.forEach((line, idx) => {
    const res = validarLineaCadena(line, idx + 1, formatoResuelto)

    if (res.valida && res.registro) {
      if (seenIds.has(res.registro.id)) {
        erroresPorLinea.push({
          linea: res.linea,
          errores: [
            `ID duplicado (${res.registro.id}): violaría la clave primaria PK_IPSST_CARGA en Oracle.`
          ],
          raw: res.raw
        })
      } else {
        seenIds.add(res.registro.id)
        registrosValidos.push(res.registro)
        totalImporte += Number(res.registro.imp || 0)
      }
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
    formatoDetectado: formatoResuelto,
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
