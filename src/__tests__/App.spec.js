// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'

import App from '../App.vue'
import { useUserStore } from '@/stores/userStore'
import { useLogStore } from '@/stores/logStore'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div>Inicio</div>' } },
      { path: '/login', component: { template: '<div>Login</div>' } },
      { path: '/passchange', component: { template: '<div>Pass</div>' } }
    ]
  })
}

async function mountApp({ authenticated = true } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)

  const userStore = useUserStore()
  if (authenticated) {
    userStore.auth = true
    userStore.user = { USERNAME: 'admin', EMAIL: 'admin@test.com', ROL: 5 }
    userStore.rol = [{ IDMENU: 1, DESCRIPCION: 'Panel', PATH: '/panel' }]
    vi.spyOn(userStore, 'fetchRol').mockResolvedValue()
  }

  const router = createTestRouter()
  await router.push(authenticated ? '/' : '/login')
  await router.isReady()

  const wrapper = mount(App, {
    global: {
      plugins: [pinia, router],
      stubs: {
        DiagnosticDialog: true,
        ApiEnvSelector: true
      }
    }
  })

  return { wrapper, userStore, logStore: useLogStore(), router }
}

describe('App.vue — barra superior y ausencia de Asistente de Prompts', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      text: vi.fn().mockResolvedValue('[]')
    })
  })

  it('no renderiza el botón ni el diálogo del Asistente de Prompts (Antigravity)', async () => {
    const { wrapper } = await mountApp({ authenticated: true })

    expect(wrapper.find('.mdi-robot-outline').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('Asistente de Prompts')
    expect(wrapper.html()).not.toContain('PromptAssistantDialog')
  })

  it('renderiza visibles en el DOM los íconos de tema, logs, cierre de sesión, usuario y menú lateral', async () => {
    const { wrapper } = await mountApp({ authenticated: true })

    const btnMenu = wrapper.find('button[aria-label="Menú lateral"]')
    const btnTema = wrapper.find('button[aria-label="Cambiar tema"]')
    const btnLogs = wrapper.find('button[aria-label="Diagnóstico y Logs"]')
    const btnLogout = wrapper.find('button[aria-label="Cerrar sesión"]')
    const btnUsuario = wrapper.find('button[aria-label="Menú de usuario"]')

    expect(btnMenu.exists()).toBe(true)
    expect(btnMenu.find('.mdi-menu').exists()).toBe(true)

    expect(btnTema.exists()).toBe(true)
    expect(btnTema.find('.mdi-theme-light-dark').exists()).toBe(true)

    expect(btnLogs.exists()).toBe(true)
    expect(btnLogs.find('.mdi-bug-outline').exists()).toBe(true)

    expect(btnLogout.exists()).toBe(true)
    expect(btnLogout.find('.mdi-logout').exists()).toBe(true)

    expect(btnUsuario.exists()).toBe(true)
    expect(btnUsuario.find('.mdi-account-circle').exists()).toBe(true)
  })

  it('ejecuta las acciones de tema, diálogo de logs y cierre de sesión al hacer clic', async () => {
    const { wrapper, userStore, logStore } = await mountApp({ authenticated: true })
    const logoutSpy = vi.spyOn(userStore, 'logout')

    const estabaOscuro = wrapper.find('.v-theme--dark').exists()
    await wrapper.find('button[aria-label="Cambiar tema"]').trigger('click')
    expect(wrapper.find('.v-theme--dark').exists()).toBe(!estabaOscuro)

    expect(logStore.isDialogOpen).toBe(false)
    await wrapper.find('button[aria-label="Diagnóstico y Logs"]').trigger('click')
    expect(logStore.isDialogOpen).toBe(true)

    await wrapper.find('button[aria-label="Cerrar sesión"]').trigger('click')
    expect(logoutSpy).toHaveBeenCalledTimes(1)
    expect(userStore.auth).toBe(false)
  })
})
