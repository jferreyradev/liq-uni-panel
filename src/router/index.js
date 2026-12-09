import { createRouter, createWebHistory } from "vue-router";
import { useUserStore } from "@/stores/userStore";
import { handleChunkLoadError } from "@/utils/chunkRecovery";

import { inicioRoutes } from "@/modules/inicio/routes";
import { authRoutes } from "@/modules/auth/routes";
import { usuariosRoutes } from "@/modules/usuarios/routes";
import { agentesRoutes } from "@/modules/agentes/routes";
import { conceptosRoutes } from "@/modules/conceptos/routes";
import { novedadesRoutes } from "@/modules/novedades/routes";
import { operacionesRoutes } from "@/modules/operaciones/routes";
import { liquidacionesRoutes } from "@/modules/liquidaciones/routes";
import { previsionalRoutes } from "@/modules/previsional/routes";
import { ipsstRoutes } from "@/modules/ipsst/routes";
import { reportesRoutes } from "@/modules/reportes/routes";
import { acreditacionesRoutes } from "@/modules/acreditaciones/routes";
import { validacionesRoutes } from "@/modules/validaciones/routes";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    ...inicioRoutes,
    ...authRoutes,
    ...usuariosRoutes,
    ...agentesRoutes,
    ...conceptosRoutes,
    ...novedadesRoutes,
    ...operacionesRoutes,
    ...liquidacionesRoutes,
    ...previsionalRoutes,
    ...ipsstRoutes,
    ...reportesRoutes,
    ...acreditacionesRoutes,
    ...validacionesRoutes,
  ],
});

router.beforeEach((to, from, next) => {
  const store = useUserStore();
  const publicPages = ["/login"];
  const authRequired = !publicPages.includes(to.path);

  // Si la sesión expiró por inactividad, forzar cierre de sesión
  if (store.auth && store.checkSessionExpired()) {
    store.logout();
    return next({ path: "/login", query: { expired: "1" } });
  }

  if (authRequired && !store.auth) {
    return next("/login");
  }

  // Si el usuario está autenticado, refrescar la última actividad registrada
  if (store.auth) {
    store.recordActivity();
  }

  next();
});

router.onError((error, to) => {
  handleChunkLoadError(error, to?.fullPath || "");
});

export default router;
