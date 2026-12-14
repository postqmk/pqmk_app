import { createRouter, createWebHistory } from 'vue-router'

import { useConnectionStore } from '@/stores/connection'
import ConnectView from '@/views/ConnectView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'connect', component: ConnectView },
    {
      path: '/keymap',
      name: 'keymap',
      component: () => import('@/views/KeymapView.vue'),
      meta: { keyboard: true },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// Pages about the keyboard need one connected
router.beforeEach((to) => {
  const connection = useConnectionStore()
  if (to.meta.keyboard && !connection.ready) return { name: 'connect' }
})

export default router
