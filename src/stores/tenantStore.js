import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
  TENANTS,
  DEFAULT_TENANT_ID,
  getTenantById,
  resolveTenantFromConfig,
  resolveTenantFromEnvironment
} from '@/config/tenants'

const STORAGE_KEY = 'liq_tenant_id'

function getStoredTenantId() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(STORAGE_KEY)
    }
  } catch {
    // ignore
  }
  return null
}

function setStoredTenantId(id) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, id)
    }
  } catch {
    // ignore
  }
}

export const useTenantStore = defineStore('tenant', () => {
  const storedId = getStoredTenantId()
  const activeTenantId = ref(storedId && TENANTS.some((t) => t.id === storedId) ? storedId : DEFAULT_TENANT_ID)
  const tenantsList = ref([...TENANTS])
  const isPredeterminedByServer = ref(false)
  const serverConfig = ref(null)

  const activeTenant = computed(() => {
    return getTenantById(activeTenantId.value)
  })

  const tenantKey = computed(() => activeTenant.value.projectKey || activeTenant.value.id)
  const tenantPort = computed(() => activeTenant.value.projectPort || '')
  const tenantName = computed(() => activeTenant.value.name)
  const tenantShortName = computed(() => activeTenant.value.shortName)
  const tenantLocation = computed(() => activeTenant.value.location)
  const tenantLogo = computed(() => activeTenant.value.logo)
  const boletaLogo = computed(() => activeTenant.value.boletaLogo)

  function setTenant(tenantId) {
    const found = tenantsList.value.find((t) => t.id === tenantId)
    if (!found) {
      console.warn(`Tenant con ID "${tenantId}" no encontrado.`)
      return false
    }

    activeTenantId.value = tenantId
    setStoredTenantId(tenantId)
    return true
  }

  function syncWithServerConfig(config) {
    if (!config || typeof config !== 'object') return false
    serverConfig.value = config
    const matched = resolveTenantFromConfig(config)
    if (matched) {
      activeTenantId.value = matched.id
      setStoredTenantId(matched.id)
      isPredeterminedByServer.value = true
      return true
    }
    return false
  }

  function syncWithApiEnvironment(envObj) {
    const matched = resolveTenantFromEnvironment(envObj)
    if (matched) {
      activeTenantId.value = matched.id
      setStoredTenantId(matched.id)
      return true
    }
    return false
  }

  return {
    activeTenantId,
    tenantsList,
    activeTenant,
    tenantKey,
    tenantPort,
    tenantName,
    tenantShortName,
    tenantLocation,
    tenantLogo,
    boletaLogo,
    isPredeterminedByServer,
    serverConfig,
    setTenant,
    syncWithServerConfig,
    syncWithApiEnvironment
  }
})
