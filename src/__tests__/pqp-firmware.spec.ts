// @vitest-environment node
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { it, expect } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useConnectionStore } from '@/stores/connection'
import { useKeymapStore } from '@/stores/keymap'
import { useMacrosStore } from '@/stores/macros'
import { SIMULATED_DEVICE } from '@/dev/simulator'
import { watch } from 'vue'
const firmware = process.env.PQP_TEST_FIRMWARE
it.skipIf(!firmware)(
  'restores a layout and switches host on the emulated R87 Pro',
  async () => {
    const proc = spawn('uv', ['run', '--script', resolve('scripts/pqp_emulator.py')], {
      cwd: firmware,
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]()
    try {
      setActivePinia(createPinia())
      const c = useConnectionStore()
      watch(
        () => c.progress,
        (p) => {
          if (p?.ready) proc.stdin.write('chord\n')
        },
      )
      await c.connect(SIMULATED_DEVICE, {
        async open() {},
        async close() {},
        async send() {},
        async exchange(p, accept) {
          proc.stdin.write(Buffer.from(p).toString('hex') + '\n')
          const line = await lines.next()
          if (line.done) throw Error('Firmware emulator stopped')
          const reply = Buffer.from(line.value, 'hex')
          expect(accept(reply)).toBe(true)
          return reply
        },
      })
      expect(c.error).toBeNull()
      const session = c.pqp!
      const keymap = useKeymapStore()
      const layout = keymap.exportLayout()
      layout.layers[0]![0] = 'KC_A'
      layout.macros = ['Hello PQP']
      await keymap.importLayout(layout)
      expect(keymap.keycodeAt(0, 0, 0)).toEqual(4)
      expect(useMacrosStore().asText()[0]).toBe('Hello PQP')
      expect(session.layout.keys.find((k) => k.encoder === 0)?.col).toBe(14)
      expect(await session.power()).toMatchObject({ battery: 64, host: 4, profile: 2 })
      expect(await session.setting(5, session.sub(5)!.settings![0]!, 'set', [50000])).toEqual([
        50000,
      ])
      await expect(session.selectHost(3, 0, false)).rejects.toThrow('LOCKED')
      await session.selectHost(4, 0, true)
    } finally {
      proc.stdin.end()
    }
  },
  15000,
)
