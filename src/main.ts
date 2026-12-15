import '@fontsource-variable/roboto-flex/opsz.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/roboto-mono/400.css'
import '@fontsource/roboto-mono/500.css'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { registerCompiler } from './superlumi/compiler'
import { compilerUrl, createWasmCompiler } from './superlumi/wasmCompiler'
import { applyTheme } from './theme'

applyTheme()
if (compilerUrl) registerCompiler(createWasmCompiler(compilerUrl))

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
