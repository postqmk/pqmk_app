import { createRouter, createWebHistory } from 'vue-router'

import { useMacrosStore } from '@/stores/macros'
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
      path: '/power',
      name: 'power',
      component: () => import('@/views/PowerView.vue'),
      meta: { keyboard: true },
    },
    {
      path: '/lighting',
      name: 'lighting',
      component: () => import('@/views/LightingView.vue'),
      meta: { keyboard: true },
    },
    {
      path: '/macros',
      name: 'macros',
      component: () => import('@/views/MacrosView.vue'),
      meta: { keyboard: true },
    },
    {
      path: '/scripts',
      name: 'scripts',
      component: () => import('@/views/ScriptsView.vue'),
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
  if (to.name === 'macros' && !useMacrosStore().count) return { name: 'keymap' }
  if (
    to.name === 'lighting' &&
    !connection.menus.length &&
    !connection.pqp?.sub(3)?.settings?.length
  )
    return { name: 'keymap' }
  if (to.name === 'power' && !connection.pqp?.has('power')) return { name: 'keymap' }
})

export default router
