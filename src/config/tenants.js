import logoConcepcion from '@/assets/tenants/concepcion.png'
import logoBurru from '@/assets/tenants/burruyacu.png'
import logoTafi from '@/assets/tenants/tafiviejo.png'
import logoTrancas from '@/assets/tenants/trancas.png'
import logoDefault from '@/assets/logo.png'

export const API_URL_PROD = import.meta.env?.VITE_API_URL || import.meta.env?.VITE_API_URL_PROD || 'https://api-rpi.liqsysonline.com'
export const API_URL_DESA = import.meta.env?.VITE_API_URL_DESA || 'https://api-desa.liqsysonline.com'

export const DEFAULT_ENDPOINTS = {
  desa: {
    boletas: `${API_URL_DESA}/api`,
    base: API_URL_DESA,
    sp: `${API_URL_DESA}/api`
  },
  prod: {
    boletas: `${API_URL_PROD}/api`,
    base: API_URL_PROD,
    sp: `${API_URL_PROD}/api`
  }
}

export const TENANTS = [
  {
    id: 'concepcion',
    idrep: 470,
    idreps: [470, 469],
    cela: '',
    name: 'Municipalidad de Concepción',
    shortName: 'Concepción',
    location: 'Concepción - Tucumán',
    logo: logoConcepcion,
    boletaLogo: logoConcepcion,
    themeColor: '#1976D2',
    allowedReports: [4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  },
  {
    id: 'burruyacu',
    idrep: 484,
    idreps: [484],
    cela: '',
    name: 'Municipalidad de Burruyacú',
    shortName: 'Burruyacú',
    location: 'Burruyacú - Tucumán',
    logo: logoBurru,
    boletaLogo: logoBurru,
    themeColor: '#2E7D32',
    allowedReports: [4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  },
  {
    id: 'tafiviejo',
    idrep: 400,
    idreps: [400, 401],
    cela: '0046',
    name: 'Municipalidad de Tafí Viejo',
    shortName: 'Tafí Viejo',
    location: 'Tafí Viejo - Tucumán',
    logo: logoTafi,
    boletaLogo: logoTafi,
    themeColor: '#00838F',
    allowedReports: [4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  },
  {
    id: 'trancas',
    idrep: 500,
    idreps: [500],
    cela: '0050',
    name: 'Municipalidad de Trancas',
    shortName: 'Trancas',
    location: 'Trancas - Tucumán',
    logo: logoTrancas,
    boletaLogo: logoTrancas,
    themeColor: '#6A1B9A',
    allowedReports: [1, 2, 4, 5]
  },
  {
    id: 'desarrollo',
    name: 'Desarrollo',
    shortName: 'Desarrollo',
    location: 'Servidor de Desarrollo / Testing',
    logo: logoDefault,
    boletaLogo: logoDefault,
    themeColor: '#7C4DFF',
    isDevelopment: true,
    allowedReports: [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  }
]

export const DEFAULT_TENANT_ID = 'concepcion'

export function getTenantById(id) {
  return TENANTS.find((t) => t.id === id) || TENANTS[0]
}

/**
 * Resuelve automáticamente el municipio predeterminado a partir del objeto
 * devuelto por la vista `view/configServer` de Oracle (campos: IdRep, Cela, Descripcion, Ambiente).
 *
 * @param {Record<string, any>} config
 * @returns {typeof TENANTS[0] | null}
 */
export function resolveTenantFromConfig(config) {
  if (!config || typeof config !== 'object') return null

  const idRep = Number(config.IDREP || config.IdRep)
  const cela = String(config.CELA ?? config.Cela ?? '').trim()
  const descripcion = String(
    config.DESCRIPCION || config.Descripcion || config.AMBIENTE || config.Ambiente || ''
  ).toLowerCase().trim()

  // 1. Coincidencia semántica explícita por DESCRIPCION / Nombre
  if (descripcion) {
    if (descripcion.includes('tafi') || descripcion.includes('tafí')) {
      return TENANTS.find((t) => t.id === 'tafiviejo') || null
    }
    if (descripcion.includes('concep')) {
      return TENANTS.find((t) => t.id === 'concepcion') || null
    }
    if (descripcion.includes('burru')) {
      return TENANTS.find((t) => t.id === 'burruyacu') || null
    }
    if (descripcion.includes('tranca')) {
      return TENANTS.find((t) => t.id === 'trancas') || null
    }
  }

  // 2. Coincidencia por IDREP exacto (soporta múltiples reparticiones por municipio, ej. 470 y 469 en Concepción)
  if (idRep) {
    const byRep = TENANTS.find(
      (t) => t.idrep === idRep || (Array.isArray(t.idreps) && t.idreps.includes(idRep))
    )
    if (byRep) return byRep
  }

  // 3. Coincidencia por CELA exacto (ignorando valores vacíos o '0'/'0000')
  if (cela && !/^0+$/.test(cela)) {
    const byCela = TENANTS.find((t) => t.cela && t.cela === cela)
    if (byCela) return byCela
  }

  return null
}

/**
 * Infiere el municipio a partir de la definición del servidor API activo
 * (id, nombre o url) cuando `view/configServer` aún no respondió o falló.
 *
 * @param {{id?: string, nombre?: string, url?: string}|null} envObj
 * @returns {typeof TENANTS[0] | null}
 */
export function resolveTenantFromEnvironment(envObj) {
  if (!envObj || typeof envObj !== 'object') return null
  const text = `${envObj.id || ''} ${envObj.nombre || ''} ${envObj.url || ''}`.toLowerCase()

  if (text.includes('tafi') || text.includes('tafí') || text.includes('api-tv') || text.includes('-tv')) {
    return TENANTS.find((t) => t.id === 'tafiviejo') || null
  }
  if (text.includes('concep') || text.includes('api-con') || text.includes('-con')) {
    return TENANTS.find((t) => t.id === 'concepcion') || null
  }
  if (text.includes('burru') || text.includes('api-bur') || text.includes('-bur')) {
    return TENANTS.find((t) => t.id === 'burruyacu') || null
  }
  if (text.includes('tranca') || text.includes('api-tra') || text.includes('-tra')) {
    return TENANTS.find((t) => t.id === 'trancas') || null
  }

  return null
}
