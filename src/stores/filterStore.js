import { defineStore } from 'pinia'
import { useEndPoints } from '@/composables/useEndPoints'
import { leerDatos } from '@/shared/services/apiService'
import { useTenantStore } from '@/stores/tenantStore'

const liqMap = new Map([
  ['1', 'Mensual'],
  ['5', 'Adicional'],
  ['2', 'SAC'],
  ['21', 'Liq Final'],
  ['10', 'Ayuda Escolar']
])

const meses = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
]

export const useFilterStore = defineStore('filter', {
  state: () => {
    const today = new Date()
    return {
      tipoliq: 1,
      nroadi: 0,
      year: today.getFullYear(),
      month: String(today.getMonth() + 1).padStart(2, '0'),
      ley: 0,
      serverConfig: {},
      serverConfigLoading: false,
      serverConfigError: null
    }
  },
  getters: {
    periodoDMY: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      const y = state.year || new Date().getFullYear()
      return `01/${m}/${y}`
    },
    filterString: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      const y = state.year || new Date().getFullYear()
      return `TipoLiquidacionId=${state.tipoliq}&GrupoAdicionalId=${state.nroadi}&Periodo=01/${m}/${y}`
    },
    filterStringLey: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      const y = state.year || new Date().getFullYear()
      return `TipoLiquidacionId=${state.tipoliq}&GrupoAdicionalId=${state.nroadi}&Ley=${state.ley}&Periodo=01/${m}/${y}`
    },
    filterPeriodoString: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      const y = state.year || new Date().getFullYear()
      return `Periodo=01/${m}/${y}`
    },
    periodoString: (state) => {
      const mIdx = (Number(state.month) || 1) - 1
      const mName = meses[mIdx] || ''
      return `${mName} - ${state.year}`
    },
    liqString: (state) =>
      `${liqMap.get(state.tipoliq.toString())}-${state.nroadi}  ${meses[state.month - 1]}-${state.year}`,
    isLey: (state) => Number(state.ley) === 1,
    leyTag: (state) => (Number(state.ley) === 1 ? 'Ley' : 'Efe'),
    leyLabel: (state) => (Number(state.ley) === 1 ? 'Ley Especial (1)' : 'Liquidación Efectivo (0)'),
    liqCompactStringLey: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      return `${state.year}${m}${liqMap.get(state.tipoliq.toString())?.substring(0, 1) || ''}${state.nroadi}_${Number(state.ley) === 1 ? 'Ley' : 'Efe'}`
    },
    liqStringLey: (state) =>
      `${liqMap.get(state.tipoliq.toString())}-${state.nroadi}  ${meses[state.month - 1]}-${state.year} [${Number(state.ley) === 1 ? 'Ley' : 'Efe'}]`,
    getURLAPI: () => {
      const { apiBase } = useEndPoints()
      return `${apiBase.value}`
    },
    liqCompactString: (state) => {
      const m = String(Number(state.month) || (new Date().getMonth() + 1)).padStart(2, '0')
      return `${state.year}${m}${liqMap.get(state.tipoliq.toString())?.substring(0, 1) || ''}${state.nroadi}`
    },
    server: (state) => `${state.serverConfig?.AMBIENTE || state.serverConfig?.Ambiente || ''}`,
    serverAmbiente: (state) => state.serverConfig?.AMBIENTE || state.serverConfig?.Ambiente || '',
    serverDescripcion: (state) => state.serverConfig?.DESCRIPCION || state.serverConfig?.Descripcion || '',
    serverCela: (state) => state.serverConfig?.CELA || state.serverConfig?.Cela || '',
    serverIdConf: (state) => state.serverConfig?.IDCONF || state.serverConfig?.IdConf || '',
    serverIdRep: (state) => state.serverConfig?.IDREP || state.serverConfig?.IdRep || '',
    hasServerConfig: (state) =>
      Boolean(
        state.serverConfig &&
          (state.serverConfig.AMBIENTE ||
            state.serverConfig.DESCRIPCION ||
            state.serverConfig.Ambiente ||
            state.serverConfig.Descripcion)
      )
  },
  actions: {
    async init() {
      await this.setConfig()
      await this.setPer()
    },
    setPeriodoFromMMYYYY(mmyyyy) {
      const clean = String(mmyyyy || '').trim()
      const parts = clean.split('/')
      if (parts.length < 2) return false
      const m = parts.length === 3 ? Number(parts[1]) : Number(parts[0])
      const y = parts.length === 3 ? Number(parts[2]) : Number(parts[1])
      if (!m || m < 1 || m > 12 || !y || y < 1900) return false
      this.month = String(m).padStart(2, '0')
      this.year = y
      return true
    },
    async setPer() {
      try {
        let res = await leerDatos('view/periodo', { query: { Activo: 1 } })
        if (!res.operacionOk || !res.datos?.length) {
          res = await leerDatos('view/periodo')
        }
        if (!res.operacionOk) {
          throw new Error(res.errmsg || `Error ${res.estado} al obtener período`)
        }
        const data = res.datos
        if (data?.[0]?.PERIODO) {
          const parts = data[0].PERIODO.split('-')
          this.year = Number(parts[0]) || parts[0]
          this.month = String(parts[1] || '').padStart(2, '0')
        }
      } catch (err) {
        console.error('[filterStore setPer]', err)
      }
    },
    async setConfig() {
      this.serverConfigLoading = true
      this.serverConfigError = null
      try {
        let res = await leerDatos('view/configServer')
        if (!res.operacionOk && (res.estado === 404 || res.estado >= 500)) {
          const fallback = await leerDatos('config')
          if (fallback.operacionOk) {
            res = fallback
          }
        }
        if (!res.operacionOk) {
          throw new Error(res.errmsg || `Error ${res.estado} al obtener configuración`)
        }
        const raw = res.datos
        const configObj = Array.isArray(raw) ? raw[0] : (raw && typeof raw === 'object' ? raw : null)
        if (configObj) {
          this.serverConfig = configObj
          try {
            const tenantStore = useTenantStore()
            tenantStore.syncWithServerConfig(configObj)
          } catch (_) {
            // Ignorar fuera de contexto Pinia
          }
        } else {
          this.serverConfig = {}
        }
      } catch (err) {
        this.serverConfigError = err.message
        // Si configServer falló, al menos sincronizar el municipio visual con el servidor API activo
        try {
          const { activeEnvironment } = useEndPoints()
          const tenantStore = useTenantStore()
          if (activeEnvironment.value) {
            tenantStore.syncWithApiEnvironment(activeEnvironment.value)
          }
        } catch (_) {
          // Ignorar fuera de contexto Pinia
        }
        console.warn('[filterStore setConfig]', err.message || err)
      } finally {
        this.serverConfigLoading = false
      }
    }
  }
})
