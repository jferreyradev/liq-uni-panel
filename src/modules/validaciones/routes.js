export const validacionesRoutes = [
  {
    path: "/validaciones",
    name: "validaciones",
    component: () => import("./views/ValidacionesView.vue"),
    meta: {
      title: "Control y Validación",
      requiresAuth: true,
    },
  },
];
