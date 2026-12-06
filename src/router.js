import { createRouter, createWebHistory } from "vue-router";
import LandingView from "./views/LandingView.vue";
import { useGeneratorStore } from "./stores/generatorStore";

const routes = [
  { path: "/", component: LandingView },
  {
    path: "/generate",
    // Lazy-loaded to keep the renderer out of the landing page bundle.
    component: () => import("./views/AsciiGeneratorView.vue"),
    beforeEnter: () => (useGeneratorStore().source ? true : "/"),
  },
  { path: "/:pathMatch(.*)*", redirect: "/" },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});
