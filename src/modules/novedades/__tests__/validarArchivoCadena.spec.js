import { describe, it, expect } from 'vitest'
import { validarLineaCadena, validarArchivoCadena } from '../utils/validarArchivoCadena'

describe('validarArchivoCadena', () => {
  it('parsea correctamente una línea válida con importe normal (/100)', () => {
    const line = '1;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;12550;01'
    const res = validarLineaCadena(line, 1)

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
      esImporteEspecial: false,
      cuota: '01',
      estado: 4
    })
  })

  it('convierte el importe especial 99999999999 a 1', () => {
    const line = '2;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;99999999999;01'
    const res = validarLineaCadena(line, 2)

    expect(res.valida).toBe(true)
    expect(res.registro.imp).toBe(1)
    expect(res.registro.esImporteEspecial).toBe(true)
    expect(res.registro.estado).toBe(4)
  })

  it('rechaza líneas sin separador punto y coma', () => {
    const line = '004620339695718PUCHARRAS CLAUDIO DARIO            1700012026102026119999999999901'
    const res = validarLineaCadena(line, 1)

    expect(res.valida).toBe(false)
    expect(res.errores[0]).toContain('separador ";"')
  })

  it('rechaza líneas con cantidad incorrecta de campos o campos vacíos', () => {
    const pocos = validarLineaCadena('1;0046;20339695718;PEREZ JUAN', 1)
    expect(pocos.valida).toBe(false)
    expect(pocos.errores[0]).toContain('se esperaban 10 campos')

    const vacio = validarLineaCadena('1;0046;;PEREZ JUAN;170;001;202610;202611;5000;01', 2)
    expect(vacio.valida).toBe(false)
    expect(vacio.errores[0]).toContain('Campos vacíos en posición 3')
  })

  it('rechaza ID o importe no numéricos, CUIL corto y períodos inválidos', () => {
    const res = validarLineaCadena('ABC;0046;203396;PEREZ JUAN;170;001;202613;202600;XYZ;01', 3)

    expect(res.valida).toBe(false)
    expect(res.errores.some((e) => e.includes('Campo 1 (ID)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 3 (CUIL)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 7 (VTO)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 8 (PER)'))).toBe(true)
    expect(res.errores.some((e) => e.includes('Campo 9 (IMP)'))).toBe(true)
  })

  it('resume archivo completo indicando si es válido y sumando importes', () => {
    const validFile = validarArchivoCadena([
      '1;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;10050;01',
      '2;0046;27222333444;GOMEZ ANA;170;001;202610;202611;99999999999;01'
    ])
    expect(validFile.esValido).toBe(true)
    expect(validFile.validasCount).toBe(2)
    expect(validFile.invalidasCount).toBe(0)
    expect(validFile.totalImporte).toBe(101.5)

    const mixedFile = validarArchivoCadena([
      '1;0046;20339695718;PUCHARRAS CLAUDIO DARIO;170;001;202610;202611;10050;01',
      'MAL;0046;123;SOLO;170;001;202610;202611;ABC;01'
    ])
    expect(mixedFile.esValido).toBe(false)
    expect(mixedFile.validasCount).toBe(1)
    expect(mixedFile.invalidasCount).toBe(1)
    expect(mixedFile.erroresPorLinea[0].linea).toBe(2)
  })
})
