import { ref, computed } from 'vue'
import { getActivePinia } from 'pinia'
import { useTenantStore } from '@/stores/tenantStore'
import { DEFAULT_ENDPOINTS, TENANTS } from '@/config/tenants'
import {
  loadApiEnvironments,
  resolveEnvApiEnvironments,
  getApiEnvironmentsSource,
  saveApiEnvironmentsToStorage,
  STORAGE_ACTIVE_ENV_ID_KEY,
  DEFAULT_API_ENVIRONMENTS
} from '@/config/apiEnvironments'

const STORAGE_ENV_KEY = 'liq_env'
const STORAGE_DESA_BASE_KEY = 'liq_desa_base'
const STORAGE_DESA_BOLETAS_KEY = 'liq_desa_boletas'
const STORAGE_DESA_SP_KEY = 'liq_desa_sp'
const STORAGE_DESA_KEY_HEADER = 'liq_desa_key'
const STORAGE_DESA_PORT_HEADER = 'liq_desa_port'
const STORAGE_AUTH_TOKEN_KEY = 'liq_token'
const STORAGE_API_KEY = 'liq_api_key'
const STORAGE_ADMIN_KEY = 'liq_admin_key'

function getStoredAuthToken() {
  try {
    if (typeof window !== 'undefined') {
      if (window.sessionStorage) {
        const sVal = window.sessionStorage.getItem(STORAGE_AUTH_TOKEN_KEY)
        if (sVal) return sVal
      }
      if (window.localStorage) {
        return window.localStorage.getItem(STORAGE_AUTH_TOKEN_KEY) || ''
      }
    }
  } catch {
    // ignore
  }
  return ''
}

function setStoredAuthToken(val) {
  try {
    if (typeof window !== 'undefined') {
      if (window.sessionStorage) {
        if (val) window.sessionStorage.setItem(STORAGE_AUTH_TOKEN_KEY, val)
        else window.sessionStorage.removeItem(STORAGE_AUTH_TOKEN_KEY)
      }
      if (window.localStorage) {
        window.localStorage.removeItem(STORAGE_AUTH_TOKEN_KEY)
      }
    }
  } catch {
    // ignore
  }
}

function getStoredEnv() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(STORAGE_ENV_KEY)
      if (val === 'Desa' || val === 'Prod') {
        return val
      }
    }
  } catch {
    // ignore
  }
  return 'Prod'
}

function setStoredEnv(val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_ENV_KEY, val)
    }
  } catch {
    // ignore
  }
}

function getStoredValue(key, fallback = '') {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(key)
      // Si el navegador tenía guardada una URL obsoleta (Deno o host anterior de pruebas), limpiarla para usar el default
      if (val && (val.includes('deno.net') || val.includes('deno.dev') || val.includes('api-rpi.liqsysonline.com'))) {
        window.localStorage.removeItem(key)
        return fallback
      }
      return val || fallback
    }
  } catch {
    // ignore
  }
  return fallback
}

function setStoredValue(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (val) {
        window.localStorage.setItem(key, val)
      } else {
        window.localStorage.removeItem(key)
      }
    }
  } catch {
    // ignore
  }
}

const defaultEnvApiKey = import.meta.env?.VITE_API_KEY || ''
const defaultEnvAdminKey = import.meta.env?.VITE_ADMIN_KEY || ''

const apiEnvironments = ref(loadApiEnvironments())
const apiEnvironmentsSource = ref(getApiEnvironmentsSource())

function isDesaEnvironment(item) {
  if (!item) return false
  const haystack = `${item.id || ''} ${item.nombre || ''} ${item.url || ''}`.toLowerCase()
  return haystack.includes('desa') || haystack.includes('local') || haystack.includes('dev')
}

function pickDefaultEnvId(list, envMode = 'Prod') {
  if (!Array.isArray(list) || list.length === 0) return null
  if (list.length === 1) return list[0].id
  if (envMode === 'Desa') {
    return (list.find(isDesaEnvironment) || list[0]).id
  }
  return (list.find((e) => !isDesaEnvironment(e)) || list[0]).id
}

function getStoredActiveEnvId(envMode = 'Prod') {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(STORAGE_ACTIVE_ENV_ID_KEY)
      if (stored && apiEnvironments.value.some((e) => e.id === stored)) {
        return stored
      }
    }
  } catch {
    // ignore
  }
  // Si hay configuración explícita por variable de entorno, auto-seleccionar el servidor adecuado
  if (apiEnvironmentsSource.value !== 'default' && apiEnvironments.value.length > 0) {
    return pickDefaultEnvId(apiEnvironments.value, envMode)
  }
  return null
}

const env = ref(getStoredEnv())
const activeEnvId = ref(getStoredActiveEnvId(env.value))

const activeEnvironment = computed(() => {
  if (!activeEnvId.value) return null
  return apiEnvironments.value.find((e) => e.id === activeEnvId.value) || null
})

const desaBaseOverride = ref(getStoredValue(STORAGE_DESA_BASE_KEY, ''))
const desaBoletasOverride = ref(getStoredValue(STORAGE_DESA_BOLETAS_KEY, ''))
const desaSpOverride = ref(getStoredValue(STORAGE_DESA_SP_KEY, ''))
const desaKeyOverride = ref(getStoredValue(STORAGE_DESA_KEY_HEADER, ''))
const desaPortOverride = ref(getStoredValue(STORAGE_DESA_PORT_HEADER, ''))
const authToken = ref(getStoredAuthToken())
const apiKeyOverride = ref(getStoredValue(STORAGE_API_KEY, defaultEnvApiKey))
const adminKeyOverride = ref(getStoredValue(STORAGE_ADMIN_KEY, defaultEnvAdminKey))

export function useEndPoints() {
  function getTenantStoreSafe() {
    if (getActivePinia()) {
      try {
        return useTenantStore()
      } catch {
        return null
      }
    }
    return null
  }

  const currentEndpoints = computed(() => {
    // 1. Si hay un ambiente API seleccionado explícitamente (ej: rpi-desa, rpi-tv), se prioriza
    if (activeEnvironment.value?.url) {
      const u = activeEnvironment.value.url.replace(/\/+$/, '')
      return {
        base: u,
        boletas: `${u}/api`,
        sp: `${u}/api`
      }
    }

    // 2. Si hay un override manual de desarrollo, se utiliza
    if (desaBaseOverride.value) {
      return {
        base: desaBaseOverride.value,
        boletas: desaBoletasOverride.value || `${desaBaseOverride.value}/api`,
        sp: desaSpOverride.value || `${desaBaseOverride.value}/api`
      }
    }

    // 3. Fallback a ambiente de producción por defecto si no hay ambiente seleccionado
    const defaultProdUrl =
      DEFAULT_API_ENVIRONMENTS.find((e) => e.id === 'rpi-tv')?.url || 'https://api-tv.liqsysonline.com'
    const defaultDesaUrl =
      DEFAULT_API_ENVIRONMENTS.find((e) => e.id === 'rpi-desa')?.url || 'https://api-desa.liqsysonline.com'
    const isDesaMode = env.value === 'Desa'
    const targetUrl = isDesaMode ? defaultDesaUrl : defaultProdUrl

    return {
      base: targetUrl,
      boletas: `${targetUrl}/api`,
      sp: `${targetUrl}/api`
    }
  })

  const apiBase = computed(() => currentEndpoints.value.base)
  const apiBoletas = computed(() => currentEndpoints.value.boletas)
  const apiSp = computed(() => currentEndpoints.value.sp)

  function buildApiHeaders(extraHeaders = {}) {
    const tStore = getTenantStoreSafe()
    const isDesaMode = env.value === 'Desa'

    // Se envía el ID semántico del tenant (ej. 'concepcion', 'tafiviejo')
    const activeTenantId = tStore?.activeTenantId || 'concepcion'
    const defaultKey = isDesaMode ? 'desarrollo' : (tStore?.tenantKey || activeTenantId)
    const defaultPort = isDesaMode ? '3005' : (tStore?.tenantPort || '')

    const projectKey = isDesaMode
      ? (desaKeyOverride.value || defaultKey)
      : (desaKeyOverride.value || defaultKey)

    const projectPort = isDesaMode
      ? (desaPortOverride.value || defaultPort)
      : (desaPortOverride.value || defaultPort)

    const token = authToken.value || getStoredAuthToken()
    // Si el ambiente activo define su propia apiKey opcional, se prioriza
    const envApiKey = activeEnvironment.value?.apiKey || ''
    const apiKey = envApiKey || apiKeyOverride.value || getStoredValue(STORAGE_API_KEY, defaultEnvApiKey)
    const adminKey = adminKeyOverride.value || getStoredValue(STORAGE_ADMIN_KEY, defaultEnvAdminKey)

    const headers = {
      'Content-Type': 'application/json',
      'x-project-key': projectKey
    }

    // Solo se incluye x-project-port si está explícitamente configurado (o en override de prueba)
    if (projectPort) {
      headers['x-project-port'] = String(projectPort)
    }

    // Inyectar credenciales del nuevo sistema de seguridad híbrido de node-apiliq
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    if (apiKey) {
      headers['X-API-Key'] = apiKey
    }

    if (adminKey) {
      headers['X-Admin-Key'] = adminKey
    }

    if (extraHeaders && typeof extraHeaders === 'object') {
      Object.entries(extraHeaders).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          headers[key] = value
        }
      })
    }

    return headers
  }

  function getBoletasHeaders(extraHeaders = {}) {
    return buildApiHeaders(extraHeaders)
  }

  function getBoletasRequestOptions(options = {}) {
    const { headers = {}, ...rest } = options
    return {
      ...rest,
      headers: {
        ...getBoletasHeaders(),
        ...headers
      }
    }
  }

  function setProd() {
    env.value = 'Prod'
    setStoredEnv('Prod')
    if (activeEnvId.value) {
      const target = apiEnvironments.value.find((e) => !isDesaEnvironment(e))
      if (target) {
        activeEnvId.value = target.id
        setStoredValue(STORAGE_ACTIVE_ENV_ID_KEY, target.id)
      } else {
        clearActiveApiEnvironment()
      }
    }
  }

  function setDesa() {
    env.value = 'Desa'
    setStoredEnv('Desa')
    if (activeEnvId.value) {
      const target = apiEnvironments.value.find(isDesaEnvironment)
      if (target) {
        activeEnvId.value = target.id
        setStoredValue(STORAGE_ACTIVE_ENV_ID_KEY, target.id)
      } else {
        clearActiveApiEnvironment()
      }
    }
  }

  function setEnv(val) {
    if (val === 'Desa') {
      setDesa()
    } else {
      setProd()
    }
  }

  function toggleEnv() {
    if (env.value === 'Desa') {
      setProd()
    } else {
      setDesa()
    }
  }

  function getDesaOverrides() {
    return {
      base: desaBaseOverride.value,
      boletas: desaBoletasOverride.value,
      sp: desaSpOverride.value,
      key: desaKeyOverride.value,
      port: desaPortOverride.value
    }
  }

  function setDesaOverrides({ base, boletas, sp, key, port }) {
    if (base !== undefined) {
      desaBaseOverride.value = base || ''
      setStoredValue(STORAGE_DESA_BASE_KEY, base || '')
    }
    if (boletas !== undefined) {
      desaBoletasOverride.value = boletas || ''
      setStoredValue(STORAGE_DESA_BOLETAS_KEY, boletas || '')
    }
    if (sp !== undefined) {
      desaSpOverride.value = sp || ''
      setStoredValue(STORAGE_DESA_SP_KEY, sp || '')
    }
    if (key !== undefined) {
      desaKeyOverride.value = key || ''
      setStoredValue(STORAGE_DESA_KEY_HEADER, key || '')
    }
    if (port !== undefined) {
      desaPortOverride.value = port || ''
      setStoredValue(STORAGE_DESA_PORT_HEADER, port || '')
    }
  }

  function resetDesaOverrides() {
    desaBaseOverride.value = ''
    desaBoletasOverride.value = ''
    desaSpOverride.value = ''
    desaKeyOverride.value = ''
    desaPortOverride.value = ''
    setStoredValue(STORAGE_DESA_BASE_KEY, '')
    setStoredValue(STORAGE_DESA_BOLETAS_KEY, '')
    setStoredValue(STORAGE_DESA_SP_KEY, '')
    setStoredValue(STORAGE_DESA_KEY_HEADER, '')
    setStoredValue(STORAGE_DESA_PORT_HEADER, '')
  }

  const isDesa = computed(() => env.value === 'Desa')
  const isProd = computed(() => env.value === 'Prod')

  function setAuthToken(val) {
    authToken.value = val || ''
    setStoredAuthToken(val || '')
  }

  function clearAuthToken() {
    authToken.value = ''
    setStoredAuthToken('')
  }

  function setApiKey(val) {
    apiKeyOverride.value = val || ''
    setStoredValue(STORAGE_API_KEY, val || '')
  }

  function setAdminKey(val) {
    adminKeyOverride.value = val || ''
    setStoredValue(STORAGE_ADMIN_KEY, val || '')
  }

  function setApiEnvironment(envId) {
    const found = apiEnvironments.value.find((e) => e.id === envId)
    if (!found) {
      console.warn(`[useEndPoints] Ambiente API con id "${envId}" no encontrado.`)
      return false
    }

    activeEnvId.value = envId
    setStoredValue(STORAGE_ACTIVE_ENV_ID_KEY, envId)

    // Limpiar overrides manuales obsoletos para que el ambiente seleccionado tenga efecto inmediato
    desaBaseOverride.value = ''
    setStoredValue(STORAGE_DESA_BASE_KEY, '')

    // Sincronizar automáticamente la apiKey del ambiente seleccionado
    const keyToSet = found.apiKey || ''
    setApiKey(keyToSet)

    // Al conmutar de backend se limpia el token de sesión previo
    clearAuthToken()
    return true
  }

  function clearActiveApiEnvironment() {
    activeEnvId.value = null
    setStoredValue(STORAGE_ACTIVE_ENV_ID_KEY, '')
  }

  function updateApiEnvironments(list) {
    if (Array.isArray(list) && list.length > 0) {
      apiEnvironments.value = [...list]
      saveApiEnvironmentsToStorage(list)
      if (activeEnvId.value && !list.some((e) => e.id === activeEnvId.value)) {
        setApiEnvironment(list[0].id)
      }
    }
  }

  function resetApiEnvironments() {
    const { list, source } = resolveEnvApiEnvironments()
    apiEnvironments.value = [...list]
    apiEnvironmentsSource.value = source
    saveApiEnvironmentsToStorage([])
    desaBaseOverride.value = ''
    setStoredValue(STORAGE_DESA_BASE_KEY, '')

    if (list.length > 0 && source !== 'default') {
      const targetId = pickDefaultEnvId(list, env.value)
      if (targetId) setApiEnvironment(targetId)
    } else {
      activeEnvId.value = null
      setStoredValue(STORAGE_ACTIVE_ENV_ID_KEY, '')
      setApiKey(defaultEnvApiKey)
    }
  }

  return {
    apiBase,
    apiBoletas,
    apiSp,
    env,
    isDesa,
    isProd,
    authToken,
    apiKeyOverride,
    adminKeyOverride,
    apiEnvironments,
    apiEnvironmentsSource,
    activeEnvId,
    activeEnvironment,
    setApiEnvironment,
    clearActiveApiEnvironment,
    updateApiEnvironments,
    resetApiEnvironments,
    setAuthToken,
    clearAuthToken,
    setApiKey,
    setAdminKey,
    setProd,
    setDesa,
    setEnv,
    toggleEnv,
    buildApiHeaders,
    getBoletasHeaders,
    getBoletasRequestOptions,
    getDesaOverrides,
    setDesaOverrides,
    resetDesaOverrides
  }
}
