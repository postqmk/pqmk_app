import { defineAsyncComponent } from 'vue'

// Keep the project links and their styles out of the default bundle.
export const ProjectLinks =
  import.meta.env.MODE === 'showcase'
    ? defineAsyncComponent(() => import('./components/ProjectLinks.vue'))
    : () => null
