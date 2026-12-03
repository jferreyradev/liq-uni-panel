// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  parseEnvironments,
  loadApiEnvironments,
  resolveEnvApiEnvironments,
  getApiEnvironmentsSource,
  saveApiEnvironmentsToStorage,
  DEFAULT_API_ENVIRONMENTS,
  STORAGE_ENVIRONMENTS_KEY,
  STORAGE_ACTIVE_ENV_ID_KEY,
  STORAGE_ENV_FINGERPRINT_KEY
} from '../apiEnvironments'

describe('apiEnvironments multi-server configuration', () => {
  let store = {}
  const mockStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, val) => { store[key] = String(val) },
    removeItem: (key) => { delete store[key] },
    clear: () => { store = {} }
  }

  beforeEach(() => {
    store = {}
    vi.stubGlobal('localStorage', mockStorage)
    if (typeof window !== 'undefined') {
      window.localStorage = mockStorage
    }
    vi.stubEnv('VITE_API_ENVIRONMENTS', '')
    vi.stubEnv('API_ENVIRONMENTS', '')
    vi.stubEnv('VITE_API_URL', '')
    vi.stubEnv('VITE_API_URL_PROD', '')
    vi.stubEnv('VITE_API_URL_DESA', '')
    vi.stubEnv('VITE_API_KEY', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('devuelve null al parsear entradas nulas o vacías', () => {
    expect(parseEnvironments(null)).toBe(null)
    expect(parseEnvironments('')).toBe(null)
    expect(parseEnvironments('[]')).toBe(null)
    expect(parseEnvironments('invalid json')).toBe(null)
  })

  it('parsea correctamente un string JSON de ambientes con url normalizada', () => {
    const raw = JSON.stringify([
      {
        id: 'serv-1',
        nombre: 'Servidor 1',
        url: 'https://api-1.com///',
        apiKey: 'key1'
      },
      {
        id: 'serv-2',
        nombre: 'Servidor 2',
        url: 'https://api-2.com',
        apiKey: 'key2'
      }
    ])

    const result = parseEnvironments(raw)
    expect(result).toHaveLength(2)
    expect(result[0].id).toBe('serv-1')
    expect(result[0].url).toBe('https://api-1.com')
    expect(result[0].apiKey).toBe('key1')
    expect(result[1].id).toBe('serv-2')
  })

  it('tolera comillas simples envolventes, comas finales y objeto único en VITE_API_ENVIRONMENTS', () => {
    const wrappedWithSingleQuotes = `'[{"id":"tv","nombre":"Tafí Viejo","url":"https://api-tv.liqsysonline.com/","apiKey":"abc",}]'`
    const parsedArray = parseEnvironments(wrappedWithSingleQuotes)
    expect(parsedArray).toHaveLength(1)
    expect(parsedArray[0]).toEqual({
      id: 'tv',
      nombre: 'Tafí Viejo',
      url: 'https://api-tv.liqsysonline.com',
      apiKey: 'abc'
    })

    const singleObject = JSON.stringify({
      id: 'unico',
      name: 'Servidor Único',
      baseUrl: 'https://unico.api.com/',
      key: 'k999'
    })
    const parsedObj = parseEnvironments(singleObject)
    expect(parsedObj).toHaveLength(1)
    expect(parsedObj[0]).toEqual({
      id: 'unico',
      nombre: 'Servidor Único',
      url: 'https://unico.api.com',
      apiKey: 'k999'
    })
  })

  it('normaliza comillas tipográficas/curvas (“ ”) pegadas desde macOS o editores de texto', () => {
    const withSmartQuotes =
      '[ { "id": "prod-tv", "nombre": "Servidor TV", "url": "https://api-tv.liqsysonline.com", "apiKey": "k1" }, {\u201Cid\u201D:\u201Dprod-con\u201D, \u201Cnombre\u201D:\u201DServidor Concepción","url":"https://api-con.liqsysonline.com\u201D, \u201CapiKey\u201D:\u201Dk2\u201D}, { "id": "prod-rpi", "nombre": "Servidor DESA\u201D, "url": "https://api-rpi.liqsysonline.com", "apiKey": "k3" } ]'

    const parsed = parseEnvironments(withSmartQuotes)
    expect(parsed).toHaveLength(3)
    expect(parsed.map((e) => e.id)).toEqual(['prod-tv', 'prod-con', 'prod-rpi'])
    expect(parsed[1].nombre).toBe('Servidor Concepción')
    expect(parsed[1].url).toBe('https://api-con.liqsysonline.com')
    expect(parsed[2].nombre).toBe('Servidor DESA')
  })

  it('guarda y carga ambientes desde localStorage cuando no hay variable de entorno', () => {
    const customList = [
      { id: 'custom-1', nombre: 'Custom', url: 'https://custom.com', apiKey: 'sec123' }
    ]

    saveApiEnvironmentsToStorage(customList)
    expect(window.localStorage.getItem(STORAGE_ENVIRONMENTS_KEY)).toContain('custom-1')

    const loaded = loadApiEnvironments()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('custom-1')
    expect(loaded[0].apiKey).toBe('sec123')
  })

  it('devuelve la lista por defecto cuando no hay nada en storage ni en env', () => {
    const loaded = loadApiEnvironments()
    expect(loaded).toEqual(DEFAULT_API_ENVIRONMENTS)
    expect(getApiEnvironmentsSource()).toBe('default')
  })

  it('prioriza VITE_API_ENVIRONMENTS y limpia localStorage obsoleto cuando cambia la configuración', () => {
    // Simular navegador con servidores viejos en localStorage (sin firma o con firma vieja)
    window.localStorage.setItem(
      STORAGE_ENVIRONMENTS_KEY,
      JSON.stringify([
        { id: 'viejo', nombre: 'Servidor Viejo', url: 'https://viejo.com', apiKey: '' }
      ])
    )
    window.localStorage.setItem(STORAGE_ACTIVE_ENV_ID_KEY, 'viejo')

    vi.stubEnv(
      'VITE_API_ENVIRONMENTS',
      JSON.stringify([
        { id: 'prod-tv', nombre: 'Tafí Viejo Prod', url: 'https://api-tv.liqsysonline.com', apiKey: 'key-prod' },
        { id: 'prod-conc', nombre: 'Concepción Prod', url: 'https://api-conc.liqsysonline.com', apiKey: 'key-conc' }
      ])
    )

    const loaded = loadApiEnvironments()
    expect(getApiEnvironmentsSource()).toBe('VITE_API_ENVIRONMENTS')
    expect(loaded).toHaveLength(2)
    expect(loaded[0].id).toBe('prod-tv')
    expect(loaded[0].apiKey).toBe('key-prod')
    expect(loaded[1].id).toBe('prod-conc')
    // Se descartó el storage viejo y el activeEnvId obsoleto
    expect(window.localStorage.getItem(STORAGE_ENVIRONMENTS_KEY)).toBe(null)
    expect(window.localStorage.getItem(STORAGE_ACTIVE_ENV_ID_KEY)).toBe(null)
    expect(window.localStorage.getItem(STORAGE_ENV_FINGERPRINT_KEY)).toMatch(/^VITE_API_ENVIRONMENTS:/)
  })

  it('soporta configuración simple VITE_API_URL + VITE_API_KEY cuando no hay VITE_API_ENVIRONMENTS', () => {
    vi.stubEnv('VITE_API_URL', 'https://api-custom.liqsysonline.com/')
    vi.stubEnv('VITE_API_KEY', 'simple-key-123')

    const { list, source } = resolveEnvApiEnvironments()
    expect(source).toBe('VITE_API_URL')
    expect(list).toHaveLength(1)
    expect(list[0].url).toBe('https://api-custom.liqsysonline.com')
    expect(list[0].apiKey).toBe('simple-key-123')
  })
})
