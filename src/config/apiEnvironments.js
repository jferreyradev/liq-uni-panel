/**
 * Configuración y soporte multi-entorno para la API (node-apiliq).
 * Permite definir múltiples entornos backend (ej. Servidores por municipio o Desarrollo),
 * cada uno con su URL base y su respectiva apiKey (X-API-Key).
 *
 * Prioridad de carga:
 *  1. Variable de entorno VITE_API_ENVIRONMENTS (JSON array u objeto)
 *  2. Variables simples VITE_API_URL + VITE_API_KEY (+ opcional VITE_API_URL_DESA)
 *  3. Fallback DEFAULT_API_ENVIRONMENTS
 *
 * Si la configuración de entorno cambia entre builds/deploys, se invalida
 * automáticamente el caché previo en localStorage mediante una firma (fingerprint).
 */

export const DEFAULT_API_ENVIRONMENTS = [
  {
    id: 'rpi-tv',
    nombre: 'Servidor TV (Tafí Viejo)',
    url: 'https://api-tv.liqsysonline.com',
    apiKey: import.meta.env?.VITE_API_KEY_TV || ''
  },
  {
    id: 'rpi-desa',
    nombre: 'Desarrollo (Cloudflare Desa)',
    url: 'https://api-desa.liqsysonline.com',
    apiKey: import.meta.env?.VITE_API_KEY_DESA || ''
  }
]

export const STORAGE_ENVIRONMENTS_KEY = 'liq_api_environments'
export const STORAGE_ACTIVE_ENV_ID_KEY = 'liq_active_env_id'
export const STORAGE_ENV_FINGERPRINT_KEY = 'liq_api_environments_fingerprint'

function normalizeItem(item, index) {
  return {
    id: String(item.id || `env-${index}`).trim(),
    nombre: String(item.nombre || item.name || item.label || `Servidor ${index + 1}`).trim(),
    url: String(item.url || item.baseUrl || item.apiUrl || '').trim().replace(/\/+$/, ''),
    apiKey: String(item.apiKey || item.api_key || item.key || '').trim()
  }
}

function tryJsonParse(str) {
  try {
    return { ok: true, value: JSON.parse(str) }
  } catch {
    return { ok: false, value: null }
  }
}

export function parseEnvironments(raw) {
  if (!raw) return null
  try {
    let parsed = raw
    if (typeof raw === 'string') {
      let text = raw.trim()
      if (!text) return null

      let attempt = tryJsonParse(text)

      // Si falla, normalizar comillas tipográficas/curvas (“”‘’), limpiar comillas
      // envolventes (común en paneles de hosting) y comas finales antes de ] o }
      if (!attempt.ok) {
        let cleaned = text
          .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
          .replace(/[\u2018\u2019]/g, "'")
        if (
          (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
          (cleaned.startsWith('"') && cleaned.endsWith('"'))
        ) {
          cleaned = cleaned.slice(1, -1).trim()
        }
        cleaned = cleaned.replace(/,\s*([}\]])/g, '$1')
        attempt = tryJsonParse(cleaned)

        // Tolerar comillas escapadas \" si el proveedor escapó el JSON
        if (!attempt.ok && cleaned.includes('\\"')) {
          attempt = tryJsonParse(cleaned.replace(/\\"/g, '"'))
        }
      }

      if (!attempt.ok) {
        console.warn('[apiEnvironments] Error al parsear formato JSON de VITE_API_ENVIRONMENTS')
        return null
      }

      parsed = attempt.value

      // JSON doblemente serializado (ej. "\"[{...}]\"")
      if (typeof parsed === 'string') {
        const secondAttempt = tryJsonParse(parsed.trim().replace(/,\s*([}\]])/g, '$1'))
        if (secondAttempt.ok) {
          parsed = secondAttempt.value
        }
      }
    }

    // Permitir tanto array de servidores como un objeto único
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : null

    if (list && list.length > 0) {
      const normalized = list
        .filter((item) => item && typeof item === 'object' && (item.url || item.baseUrl || item.apiUrl || item.id))
        .map(normalizeItem)

      return normalized.length > 0 ? normalized : null
    }
  } catch (err) {
    console.warn('[apiEnvironments] Error al parsear formato JSON de API_ENVIRONMENTS:', err)
  }
  return null
}

function computeFingerprint(source, list) {
  const raw = JSON.stringify({ source, list })
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${source}:${(hash >>> 0).toString(16)}`
}

/**
 * Resuelve la lista autoritativa de ambientes a partir de las variables de entorno de Vite.
 *
 * @returns {{ list: Array<{id: string, nombre: string, url: string, apiKey: string}>, source: 'VITE_API_ENVIRONMENTS'|'VITE_API_URL'|'default' }}
 */
export function resolveEnvApiEnvironments() {
  const envVar =
    import.meta.env?.VITE_API_ENVIRONMENTS ||
    import.meta.env?.API_ENVIRONMENTS
  const fromEnv = parseEnvironments(envVar)
  if (fromEnv && fromEnv.length > 0) {
    return { list: fromEnv, source: 'VITE_API_ENVIRONMENTS' }
  }

  const singleUrl = String(
    import.meta.env?.VITE_API_URL || import.meta.env?.VITE_API_URL_PROD || ''
  ).trim().replace(/\/+$/, '')

  if (singleUrl) {
    const list = [
      {
        id: 'env-prod',
        nombre: String(import.meta.env?.VITE_API_NAME || 'Servidor API').trim(),
        url: singleUrl,
        apiKey: String(import.meta.env?.VITE_API_KEY || '').trim()
      }
    ]
    const desaUrl = String(import.meta.env?.VITE_API_URL_DESA || '').trim().replace(/\/+$/, '')
    if (desaUrl && desaUrl !== singleUrl) {
      list.push({
        id: 'env-desa',
        nombre: 'Desarrollo',
        url: desaUrl,
        apiKey: String(import.meta.env?.VITE_API_KEY_DESA || '').trim()
      })
    }
    return { list, source: 'VITE_API_URL' }
  }

  return {
    list: DEFAULT_API_ENVIRONMENTS.map((e) => ({ ...e })),
    source: 'default'
  }
}

export function getApiEnvironmentsSource() {
  return resolveEnvApiEnvironments().source
}

export function loadApiEnvironments() {
  const { list: envDefaults, source } = resolveEnvApiEnvironments()
  const currentFingerprint = computeFingerprint(source, envDefaults)

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const prevFingerprint = window.localStorage.getItem(STORAGE_ENV_FINGERPRINT_KEY)
      const stored = window.localStorage.getItem(STORAGE_ENVIRONMENTS_KEY)
      const parsedStored = parseEnvironments(stored)

      // Si hay variable de entorno explícita y cambió respecto a la última visita
      // (o el navegador tenía localStorage viejo sin firma), prevalece la variable de entorno.
      if (source !== 'default' && prevFingerprint !== currentFingerprint) {
        window.localStorage.setItem(STORAGE_ENV_FINGERPRINT_KEY, currentFingerprint)
        window.localStorage.removeItem(STORAGE_ENVIRONMENTS_KEY)

        const storedActive = window.localStorage.getItem(STORAGE_ACTIVE_ENV_ID_KEY)
        if (storedActive && !envDefaults.some((e) => e.id === storedActive)) {
          window.localStorage.removeItem(STORAGE_ACTIVE_ENV_ID_KEY)
        }
        return envDefaults
      }

      if (parsedStored && parsedStored.length > 0) {
        let changed = false
        const enriched = parsedStored.map((item) => {
          const match = envDefaults.find((d) => d.id === item.id || (d.url && d.url === item.url))
          let apiKey = item.apiKey
          if (!apiKey && match?.apiKey) {
            apiKey = match.apiKey
            changed = true
          }

          let nombre = item.nombre
          if (nombre === 'Desarrollo Local' && item.id === 'rpi-tv') {
            nombre = 'Servidor TV (Tafí Viejo)'
            changed = true
          } else if (nombre === 'Producción (Raspberry Pi)' && item.id === 'rpi-desa') {
            nombre = 'Desarrollo (Cloudflare Desa)'
            changed = true
          }

          return {
            ...item,
            nombre: nombre || match?.nombre || item.id,
            apiKey: apiKey || match?.apiKey || ''
          }
        })

        // Si existen servidores en la variable de entorno que faltan en storage, incorporarlos
        if (source !== 'default') {
          for (const envItem of envDefaults) {
            const exists = enriched.some((s) => s.id === envItem.id || (envItem.url && s.url === envItem.url))
            if (!exists) {
              enriched.push({ ...envItem })
              changed = true
            }
          }
        }

        if (changed) {
          saveApiEnvironmentsToStorage(enriched)
        }
        return enriched
      }

      if (source !== 'default') {
        window.localStorage.setItem(STORAGE_ENV_FINGERPRINT_KEY, currentFingerprint)
      }
    } catch {
      // ignore
    }
  }

  return envDefaults
}

export function saveApiEnvironmentsToStorage(list) {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const { list: envDefaults, source } = resolveEnvApiEnvironments()
      const currentFingerprint = computeFingerprint(source, envDefaults)

      if (Array.isArray(list) && list.length > 0) {
        window.localStorage.setItem(STORAGE_ENVIRONMENTS_KEY, JSON.stringify(list))
        window.localStorage.setItem(STORAGE_ENV_FINGERPRINT_KEY, currentFingerprint)
      } else {
        window.localStorage.removeItem(STORAGE_ENVIRONMENTS_KEY)
        window.localStorage.setItem(STORAGE_ENV_FINGERPRINT_KEY, currentFingerprint)
      }
    } catch (e) {
      console.warn('[apiEnvironments] Error al guardar en localStorage:', e)
    }
  }
}
