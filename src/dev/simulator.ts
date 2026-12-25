/**
 * A simulated R87 Pro for development (`npm run dev`, then "Use the simulator" on the connect page): answers VIA
 * and SuperLumi commands from memory, so the pages can be tried without a keyboard. Not part of production builds.
 */
import { padPacket, type DeviceTransport, type ReplyFilter } from '@/hid/transport'
import { KEYCODES_VERSION_BCD, parseKeycode } from '@/keycodes'
import { buildLayout, type ViaDefinition } from '@/via/definition'
import r87 from '@/definitions/royal_kludge_r87pro_tri_mode.json'

const ROWS = 6
const COLS = 17
const LAYERS = 5
const MACROS = 16
const MACRO_BUFFER = 512

// Layer 0 in the definition's key order (the knob, 3,14, ends the first row)
const BASE = `KC_ESC KC_F1 KC_F2 KC_F3 KC_F4 KC_F5 KC_F6 KC_F7 KC_F8 KC_F9 KC_F10 KC_F11 KC_F12 KC_CALC KC_PSCR KC_SCRL KC_PAUS KC_MUTE
KC_GRV KC_1 KC_2 KC_3 KC_4 KC_5 KC_6 KC_7 KC_8 KC_9 KC_0 KC_MINS KC_EQL KC_BSPC KC_INS KC_HOME KC_PGUP
KC_TAB KC_Q KC_W KC_E KC_R KC_T KC_Y KC_U KC_I KC_O KC_P KC_LBRC KC_RBRC KC_BSLS KC_DEL KC_END KC_PGDN
LT(1,KC_CAPS) KC_A KC_S KC_D KC_F KC_G KC_H KC_J KC_K KC_L KC_SCLN KC_QUOT KC_ENT
KC_LSFT KC_Z KC_X KC_C KC_V KC_B KC_N KC_M KC_COMM KC_DOT KC_SLSH KC_RSFT KC_UP
KC_LCTL KC_LGUI KC_LALT KC_SPC KC_RALT MO(1) KC_APP KC_RCTL KC_LEFT KC_DOWN KC_RGHT`

const FN: Record<string, string> = {
  '0,1': 'KC_BRID',
  '0,2': 'KC_BRIU',
  '0,10': 'KC_MUTE',
  '0,11': 'KC_VOLD',
  '0,12': 'KC_VOLU',
  '0,14': 'RM_EDIT',
  '1,1': 'RM_SLT1',
  '1,2': 'RM_SLT2',
  '1,3': 'RM_SLT3',
  '1,13': 'RM_TOGG',
  '2,1': 'BT_PRF1',
  '2,2': 'BT_PRF2',
  '2,3': 'BT_PRF3',
  '2,4': 'RM_CLR',
  '2,10': 'QK_KB_0',
  '3,12': 'QK_KB_1',
  '4,5': 'NK_TOGG',
  '5,5': 'EE_CLR',
  '4,15': 'RM_VALU',
  '5,14': 'RM_SPDD',
  '5,15': 'RM_VALD',
  '5,16': 'RM_SPDU',
}

export function sampleKeymap() {
  const keymap = new Uint16Array(LAYERS * ROWS * COLS)
  keymap.fill(0x0001)
  const keys = buildLayout(r87 as unknown as ViaDefinition).keys
  const names = BASE.split(/\s+/)
  keys.forEach((k, i) => {
    keymap[k.row * COLS + k.col] = parseKeycode(names[i] ?? 'KC_NO')
  })
  for (const [pos, name] of Object.entries(FN)) {
    const [r, c] = pos.split(',').map(Number)
    keymap[ROWS * COLS + r! * COLS + c!] = parseKeycode(name)
  }
  return keymap
}

export class SimulatedKeyboard implements DeviceTransport {
  private keymap = new Uint16Array(LAYERS * ROWS * COLS)
  private encoders = new Uint16Array(LAYERS * 2)
  private macros = new Uint8Array(MACRO_BUFFER)
  private layoutOptions = 0
  private custom = new Map<string, number[]>([
    ['3:1', [200]],
    ['3:2', [46]],
    ['3:3', [128]],
    ['3:4', [130, 255]],
    ['2:1', [120]],
    ['2:2', [9]],
    ['2:3', [128]],
    ['2:4', [0, 255]],
  ])
  private upload = new Uint8Array()
  private script = new Uint8Array()
  private polls = 0
  private token = 0

  constructor() {
    this.reset()
    new TextEncoder().encodeInto('Hello from PQMK!', this.macros)
  }

  private reset() {
    this.keymap.set(sampleKeymap())
    this.encoders.fill(0x0001)
    this.encoders[0] = parseKeycode('KC_VOLD')
    this.encoders[1] = parseKeycode('KC_VOLU')
  }

  async open() {}
  async close() {}
  async send() {}

  async exchange(packet: Uint8Array, accept: ReplyFilter): Promise<Uint8Array> {
    await new Promise((resolve) => setTimeout(resolve, 2))
    const reply = padPacket(packet)
    if (packet[0] === 0xf5) this.superlumi(packet, reply)
    else this.via(packet, reply)
    if (!accept(reply)) throw new Error('The simulator’s reply was not accepted')
    return reply
  }

  private via(p: Uint8Array, r: Uint8Array) {
    const be16 = (at: number) => (p[at]! << 8) | p[at + 1]!
    const put32 = (v: number) =>
      r.set([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff], 2)
    switch (p[0]) {
      case 0x01:
        r.set([0, 13], 1)
        break
      case 0x02:
        if (p[1] === 0x01) put32(Math.floor(performance.now()))
        else if (p[1] === 0x02) put32(this.layoutOptions)
        else if (p[1] === 0x04) put32(0)
        else if (p[1] === 0x06) put32(KEYCODES_VERSION_BCD)
        else r[0] = 0xff
        break
      case 0x03:
        if (p[1] === 0x02)
          this.layoutOptions = ((p[2]! << 24) | (p[3]! << 16) | (p[4]! << 8) | p[5]!) >>> 0
        else if (p[1] !== 0x05) r[0] = 0xff
        break
      case 0x04: {
        const v = this.keymap[(p[1]! * ROWS + p[2]!) * COLS + p[3]!] ?? 0
        r.set([v >> 8, v & 0xff], 4)
        break
      }
      case 0x05:
        this.keymap[(p[1]! * ROWS + p[2]!) * COLS + p[3]!] = be16(4)
        break
      case 0x06:
        this.reset()
        break
      case 0x07:
        this.custom.set(`${p[1]}:${p[2]}`, Array.from(p.subarray(3, 5)))
        break
      case 0x08:
        r.set(this.custom.get(`${p[1]}:${p[2]}`) ?? [0, 0], 3)
        break
      case 0x09:
        break
      case 0x0c:
        r[1] = MACROS
        break
      case 0x0d:
        r.set([MACRO_BUFFER >> 8, MACRO_BUFFER & 0xff], 1)
        break
      case 0x0e:
        r.set(this.macros.subarray(be16(1), be16(1) + p[3]!), 4)
        break
      case 0x0f:
        this.macros.set(p.subarray(4, 4 + p[3]!), be16(1))
        break
      case 0x10:
        this.macros.fill(0)
        break
      case 0x11:
        r[1] = LAYERS
        break
      case 0x12: {
        const bytes = new Uint8Array(this.keymap.length * 2)
        this.keymap.forEach((v, i) => bytes.set([v >> 8, v & 0xff], i * 2))
        r.set(bytes.subarray(be16(1), be16(1) + p[3]!), 4)
        break
      }
      case 0x13:
        for (let i = 0; i < p[3]!; i += 2) {
          const at = (be16(1) + i) / 2
          this.keymap[at] = (p[4 + i]! << 8) | p[5 + i]!
        }
        break
      case 0x14: {
        const v = this.encoders[p[1]! * 2 + (p[3] ? 1 : 0)] ?? 0
        r.set([v >> 8, v & 0xff], 4)
        break
      }
      case 0x15:
        this.encoders[p[1]! * 2 + (p[3] ? 1 : 0)] = be16(4)
        break
      default:
        r[0] = 0xff
    }
  }

  private superlumi(p: Uint8Array, r: Uint8Array) {
    const le16 = (at: number) => p[at]! | (p[at + 1]! << 8)
    const le32 = (at: number) => (le16(at) | (le16(at + 2) << 16)) >>> 0
    switch (p[1]) {
      case 0:
        r.set(
          [7, 0x00, 0x08, 0x00, 0x04, 121, ROWS, COLS, this.script.length ? 1 : 0, 0, 1, 1, 3, 3],
          3,
        )
        break
      case 1:
        this.upload = new Uint8Array(le16(3))
        break
      case 2:
        this.upload.set(p.subarray(6, 6 + p[5]!), le16(3))
        break
      case 3:
        // Bytes 3-6 are the tag, which the reply keeps; 7-10 the token, which it leaves out
        this.token = le32(7)
        r.fill(0, 7, 11)
        this.polls = 0
        r[2] = 0x87
        break
      case 6: {
        const token = le32(7)
        r.fill(0, 7, 11)
        if (token !== this.token) r[2] = 0x83
        else if (this.polls++ < 25) {
          r[2] = 0x87
          r[7] = this.polls > 5 ? 1 : 0 // the keys count once the blink has shown for a while
        } else this.script = this.upload
        break
      }
      case 7:
        r.set(this.upload.subarray(le16(3), le16(3) + p[5]!), 6)
        break
      case 4: {
        const n = this.script.length
        r.set([n & 0xff, n >> 8, this.script[n - 2] ?? 0, this.script[n - 1] ?? 0], 3)
        break
      }
      case 5:
        this.script = new Uint8Array()
        break
      default:
        r[2] = 0x80
    }
  }
}

/** Stands in for the HIDDevice. */
export const SIMULATED_DEVICE = {
  productName: 'R87 Pro (simulated)',
  vendorId: 0x342d,
  productId: 0xe45c,
  collections: [],
  opened: true,
} as unknown as HIDDevice
