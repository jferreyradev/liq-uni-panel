// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useTenantStore } from '../tenantStore'
import { useEndPoints } from '@/composables/useEndPoints'
import { getReparticionesMunicipio } from '@/config/tenants'

describe('TenantStore and Multi-Tenant Integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    if (typeof localStorage !== 'undefined' && localStorage.clear) {
      localStorage.clear()
    }
  })

  it('inicializa con el municipio por defecto (Concepción)', () => {
    const store = useTenantStore()
    expect(store.activeTenantId).toBe('concepcion')
    expect(store.tenantKey).toBe('concepcion')
    expect(store.tenantName).toContain('Concepción')
  })

  it('contiene la lista completa de municipios y entorno de desarrollo', () => {
    const store = useTenantStore()
    expect(store.tenantsList).toHaveLength(5)
    const ids = store.tenantsList.map((t) => t.id)
    expect(ids).toEqual(['concepcion', 'burruyacu', 'tafiviejo', 'trancas', 'desarrollo'])
  })

  it('permite conmutar a Burruyacú y actualiza la key de tenant', () => {
    const store = useTenantStore()
    const ok = store.setTenant('burruyacu')
    expect(ok).toBe(true)
    expect(store.activeTenantId).toBe('burruyacu')
    expect(store.tenantKey).toBe('burruyacu')
  })

  it('permite conmutar a Tafí Viejo y actualiza key de tenant', () => {
    const store = useTenantStore()
    const ok = store.setTenant('tafiviejo')
    expect(ok).toBe(true)
    expect(store.activeTenantId).toBe('tafiviejo')
    expect(store.tenantKey).toBe('tafiviejo')
  })

  it('permite conmutar a Trancas y actualiza key de tenant', () => {
    const store = useTenantStore()
    const ok = store.setTenant('trancas')
    expect(ok).toBe(true)
    expect(store.activeTenantId).toBe('trancas')
    expect(store.tenantKey).toBe('trancas')
  })

  it('permite conmutar a Desarrollo y actualiza key a desarrollo', () => {
    const store = useTenantStore()
    const ok = store.setTenant('desarrollo')
    expect(ok).toBe(true)
    expect(store.activeTenantId).toBe('desarrollo')
    expect(store.tenantKey).toBe('desarrollo')
    expect(store.tenantShortName).toBe('Desarrollo')
  })

  it('conecta con useEndPoints y genera encabezados reactivos limpios', () => {
    const store = useTenantStore()
    const { getBoletasHeaders } = useEndPoints()

    store.setTenant('burruyacu')
    let headers = getBoletasHeaders()
    expect(headers['x-project-key']).toBe('burruyacu')

    store.setTenant('trancas')
    headers = getBoletasHeaders()
    expect(headers['x-project-key']).toBe('trancas')

    store.setTenant('desarrollo')
    headers = getBoletasHeaders()
    expect(headers['x-project-key']).toBe('desarrollo')
  })

  it('respeta la asignación de reportes permitidos según el municipio', () => {
    const store = useTenantStore()
    expect(store.activeTenant.allowedReports).toEqual([4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])

    store.setTenant('trancas')
    expect(store.activeTenant.allowedReports).toEqual([1, 2, 4, 5])

    store.setTenant('tafiviejo')
    expect(store.activeTenant.allowedReports).toEqual([4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
  })

  it('permite alternar entre Producción y Desarrollo con useEndPoints y persiste en localStorage', () => {
    const { env, setDesa, setProd, toggleEnv, apiBase, isDesa, isProd } = useEndPoints()

    setProd()
    expect(env.value).toBe('Prod')
    expect(isProd.value).toBe(true)
    expect(isDesa.value).toBe(false)
    expect(apiBase.value).toContain('api-tv.liqsysonline.com')

    setDesa()
    expect(env.value).toBe('Desa')
    expect(isDesa.value).toBe(true)
    expect(isProd.value).toBe(false)
    expect(apiBase.value).toContain('api-desa.liqsysonline.com')
    if (typeof window !== 'undefined' && window.localStorage) {
      expect(window.localStorage.getItem('liq_env')).toBe('Desa')
    }

    toggleEnv()
    expect(env.value).toBe('Prod')
    expect(apiBase.value).toContain('api-tv.liqsysonline.com')
    if (typeof window !== 'undefined' && window.localStorage) {
      expect(window.localStorage.getItem('liq_env')).toBe('Prod')
    }
  })

  it('sincroniza automáticamente el municipio a partir de la respuesta de configServer', () => {
    const store = useTenantStore()
    expect(store.activeTenantId).toBe('concepcion')
    expect(store.isPredeterminedByServer).toBe(false)

    // Respuesta típica de configServer en Tafí Viejo (Raspberry Pi)
    const ok = store.syncWithServerConfig({
      IDCONF: 1,
      IDREP: 400,
      AMBIENTE: 'DESARROLLO',
      CELA: '0046'
    })

    expect(ok).toBe(true)
    expect(store.activeTenantId).toBe('tafiviejo')
    expect(store.activeTenant.idreps).toEqual([400, 401])
    expect(store.tenantName).toContain('Tafí Viejo')
    expect(store.isPredeterminedByServer).toBe(true)

    // También reconoce la segunda repartición de Tafí Viejo (401)
    expect(store.syncWithServerConfig({ IDREP: 401 })).toBe(true)
    expect(store.activeTenantId).toBe('tafiviejo')

    // Respuesta real de Concepción (IDREP 470, CELA 0)
    store.syncWithServerConfig({
      IDREP: 470,
      CELA: '0',
      DESCRIPCION: 'MUNICIPALIDAD DE CONCEPCION'
    })
    expect(store.activeTenantId).toBe('concepcion')

    // Respuesta de HCD Concepción (IDREP 469, CELA 0) sin descripción
    store.syncWithServerConfig({
      IDREP: 469,
      CELA: 0
    })
    expect(store.activeTenantId).toBe('concepcion')

    // Respuesta con IDREP de Burruyacú (484)
    store.syncWithServerConfig({
      IDREP: 484
    })
    expect(store.activeTenantId).toBe('burruyacu')

    // Respuesta con IDREP de Trancas
    store.syncWithServerConfig({
      IDREP: 500
    })
    expect(store.activeTenantId).toBe('trancas')
  })

  it('getReparticionesMunicipio devuelve únicamente las reparticiones del servidor/municipio conectado', () => {
    const store = useTenantStore()

    // Tafí Viejo -> solo 400 y 401
    const tv = getReparticionesMunicipio({
      serverConfig: { IDREP: 400, DESCRIPCION: 'MUNICIPALIDAD DE TAFI VIEJO' },
      activeTenant: store.activeTenant,
      includeAll: true
    })
    expect(tv.map((r) => r.value)).toEqual([0, 400, 401])

    // Concepción -> solo 470 y 469
    const conc = getReparticionesMunicipio({
      serverConfig: { IDREP: 470, DESCRIPCION: 'MUNICIPALIDAD DE CONCEPCION' },
      activeTenant: store.activeTenant,
      includeAll: false
    })
    expect(conc.map((r) => r.value)).toEqual([470, 469])

    // IDREP no catalogado -> solo ese IDREP (nunca mezcla Concepción)
    const otro = getReparticionesMunicipio({
      serverConfig: { IDREP: 777, DESCRIPCION: 'MUNI NUEVA' },
      activeTenant: store.activeTenant,
      includeAll: false
    })
    expect(otro.map((r) => r.value)).toEqual([777])

    // Sin serverConfig aún, pero conectado a api-tv -> solo 400 y 401
    const porEnv = getReparticionesMunicipio({
      serverConfig: {},
      activeEnvironment: { id: 'rpi-tv', url: 'https://api-tv.liqsysonline.com' },
      activeTenant: store.activeTenant,
      includeAll: false
    })
    expect(porEnv.map((r) => r.value)).toEqual([400, 401])
  })
})

