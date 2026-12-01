import { describe, it, expect } from 'vitest'
import {
  validarLineaCadena,
  validarArchivoCadena,
  detectarFormatoArchivo
} from '../utils/validarArchivoCadena'

describe('validarArchivoCadena', () => {
  it('parsea correctamente una línea delimitada por ";" con importe normal (/100)', () => {
    const line = '1;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;12550;01'
    const res = validarLineaCadena(line, 1, 'delimitado')

    expect(res.valida).toBe(true)
    expect(res.errores).toEqual([])
    expect(res.registro).toEqual({
      linea: 1,
      id: 1,
      cela: '0046',
      cuil: '20339695718',
      apellido: 'PUCHARRAS',
      nombre: 'CLAUDIO DARIO',
      cod: '170',
      subcod: '001',
      vto: '202610',
      per: '202611',
      imp: 125.5,
      importe: '125.5',
      esImporteEspecial: false,
      cuota: '01',
      codigo_extra: '01',
      estado: 4
    })
  })

  it('convierte el importe especial 99999999999 a 1 y acepta PER = 000000', () => {
    const line = '2;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202611;000000;99999999999;01'
    const res = validarLineaCadena(line, 2, 'delimitado')

    expect(res.valida).toBe(true)
    expect(res.registro.imp).toBe(1)
    expect(res.registro.importe).toBe('1')
    expect(res.registro.per).toBe('000000')
    expect(res.registro.esImporteEspecial).toBe(true)
    expect(res.registro.estado).toBe(4)
  })

  it('auto-detecta y descompone líneas reales de ancho fijo IPSST (81 caracteres)', () => {
    const lines = [
      '004620339695718PUCHARRAS CLAUDIO DARIO            1700012026102026119999999999901',
      '004620178938224MIRAGAYA MARCELO JOSE              1470012026110000000000072000002'
    ]

    expect(detectarFormatoArchivo(lines)).toBe('ancho_fijo')

    const fileRes = validarArchivoCadena(lines, 'auto')
    expect(fileRes.esValido).toBe(true)
    expect(fileRes.formatoDetectado).toBe('ancho_fijo')
    expect(fileRes.validasCount).toBe(2)

    expect(fileRes.registrosValidos[0]).toMatchObject({
      id: 1,
      cela: '0046',
      cuil: '20339695718',
      apellido: 'PUCHARRAS',
      nombre: 'CLAUDIO DARIO',
      cod: '170',
      subcod: '001',
      vto: '202610',
      per: '202611',
      imp: 1,
      importe: '1',
      codigo_extra: '01',
      estado: 4
    })

    expect(fileRes.registrosValidos[1]).toMatchObject({
      id: 2,
      cela: '0046',
      cuil: '20178938224',
      apellido: 'MIRAGAYA',
      nombre: 'MARCELO JOSE',
      cod: '147',
      subcod: '001',
      vto: '202611',
      per: '000000',
      imp: 7200,
      importe: '7200',
      codigo_extra: '02',
      estado: 4
    })
  })

  it('rechaza líneas cortas o sin formato válido', () => {
    const res = validarLineaCadena('TEXTO CUALQUIERA INVALIDO', 1, 'auto')
    expect(res.valida).toBe(false)
    expect(res.errores[0]).toContain('separador ";"')
  })

  it('rechaza cantidad incorrecta de campos, campos vacíos e IDs duplicados', () => {
    const pocos = validarLineaCadena('1;0046;20339695718;PEREZ JUAN', 1, 'delimitado')
    expect(pocos.valida).toBe(false)
    expect(pocos.errores[0]).toContain('se esperaban 10 campos')

    const vacio = validarLineaCadena('1;0046;;PEREZ JUAN;170;001;202610;202611;5000;01', 2, 'delimitado')
    expect(vacio.valida).toBe(false)
    expect(vacio.errores[0]).toContain('Campos vacíos en posición 3')

    const dup = validarArchivoCadena([
      '1;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;10050;01',
      '1;0046;27222333444;GOMEZ ANA;170;001;202610;202611;99999999999;01'
    ])
    expect(dup.esValido).toBe(false)
    expect(dup.erroresPorLinea[0].errores[0]).toContain('ID duplicado')
  })

  it('rechaza ID o importe no numéricos, CUIL corto y períodos inválidos', () => {
    const res = validarLineaCadena('ABC;0046;203396;PEREZ JUAN;170;001;202613;202699;XYZ;01', 3, 'delimitado')

    expect(res.valida).toBe(false)
    expect(res.errores.some((e) => e.includes('Campo 1 (ID)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 3 (CUIL)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 7 (VTO)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 8 (PER)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 9 (IMPORTE)'))).toBe(true)
  })
})
