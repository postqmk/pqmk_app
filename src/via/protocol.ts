/**
 * The VIA raw HID protocol as implemented by quantum/via.c (protocol version 13).
 */
import { padPacket, type Transport } from '@/hid/transport'

export const VIA_UNHANDLED = 0xff
/** Bytes of payload in a buffer read or write. */
export const BUFFER_CHUNK = 28

export const enum ViaCommand {
  GetProtocolVersion = 0x01,
  GetKeyboardValue = 0x02,
  SetKeyboardValue = 0x03,
  DynamicKeymapGetKeycode = 0x04,
  DynamicKeymapSetKeycode = 0x05,
  DynamicKeymapReset = 0x06,
  CustomSetValue = 0x07,
  CustomGetValue = 0x08,
  CustomSave = 0x09,
  MacroGetCount = 0x0c,
  MacroGetBufferSize = 0x0d,
  MacroGetBuffer = 0x0e,
  MacroSetBuffer = 0x0f,
  MacroReset = 0x10,
  DynamicKeymapGetLayerCount = 0x11,
  DynamicKeymapGetBuffer = 0x12,
  DynamicKeymapSetBuffer = 0x13,
  DynamicKeymapGetEncoder = 0x14,
  DynamicKeymapSetEncoder = 0x15,
}

export const enum KeyboardValue {
  Uptime = 0x01,
  LayoutOptions = 0x02,
  SwitchMatrixState = 0x03,
  FirmwareVersion = 0x04,
  DeviceIndication = 0x05,
  KeycodesVersion = 0x06,
}

export class ViaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ViaError'
  }
}

export class ViaUnhandledError extends ViaError {
  constructor(readonly command: number) {
    super(`The keyboard does not support VIA command 0x${command.toString(16).padStart(2, '0')}`)
    this.name = 'ViaUnhandledError'
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array, from: number, to: number): boolean {
  for (let i = from; i < to; i++) if (a[i] !== b[i]) return false
  return true
}

const be16 = (r: Uint8Array, at: number) => ((r[at] ?? 0) << 8) | (r[at + 1] ?? 0)
const be32 = (r: Uint8Array, at: number) =>
  (((r[at] ?? 0) << 24) | ((r[at + 1] ?? 0) << 16) | ((r[at + 2] ?? 0) << 8) | (r[at + 3] ?? 0)) >>>
  0

export class ViaClient {
  constructor(private readonly transport: Transport) {}

  /**
   * Sends a command. Replies echo the request; `echo` says how many argument bytes the firmware leaves as they are,
   * which tells our reply apart from replies to other programs. Unhandled commands come back with 0xFF first.
   */
  private async command(
    id: number,
    args: ArrayLike<number> = [],
    echo = args.length,
  ): Promise<Uint8Array> {
    const packet = padPacket([id, ...Array.from(args)])
    const reply = await this.transport.exchange(
      packet,
      (r) => (r[0] === id || r[0] === VIA_UNHANDLED) && sameBytes(r, packet, 1, 1 + echo),
    )
    if (reply[0] === VIA_UNHANDLED) throw new ViaUnhandledError(id)
    return reply
  }

  async getProtocolVersion(): Promise<number> {
    const r = await this.command(ViaCommand.GetProtocolVersion)
    return be16(r, 1)
  }

  private async getKeyboardValue32(value: KeyboardValue): Promise<number> {
    const r = await this.command(ViaCommand.GetKeyboardValue, [value], 1)
    return be32(r, 2)
  }

  getUptime(): Promise<number> {
    return this.getKeyboardValue32(KeyboardValue.Uptime)
  }

  getLayoutOptions(): Promise<number> {
    return this.getKeyboardValue32(KeyboardValue.LayoutOptions)
  }

  async setLayoutOptions(value: number): Promise<void> {
    await this.command(ViaCommand.SetKeyboardValue, [
      KeyboardValue.LayoutOptions,
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff,
    ])
  }

  getFirmwareVersion(): Promise<number> {
    return this.getKeyboardValue32(KeyboardValue.FirmwareVersion)
  }

  getKeycodesVersion(): Promise<number> {
    return this.getKeyboardValue32(KeyboardValue.KeycodesVersion)
  }

  /** Makes the keyboard flash its lights, to tell it apart from others. */
  async setDeviceIndication(value: number): Promise<void> {
    await this.command(ViaCommand.SetKeyboardValue, [KeyboardValue.DeviceIndication, value & 0xff])
  }

  async getLayerCount(): Promise<number> {
    const r = await this.command(ViaCommand.DynamicKeymapGetLayerCount, [], 0)
    return r[1] ?? 0
  }

  async getKeycode(layer: number, row: number, col: number): Promise<number> {
    const r = await this.command(ViaCommand.DynamicKeymapGetKeycode, [layer, row, col], 3)
    return be16(r, 4)
  }

  async setKeycode(layer: number, row: number, col: number, keycode: number): Promise<void> {
    await this.command(ViaCommand.DynamicKeymapSetKeycode, [
      layer,
      row,
      col,
      keycode >> 8,
      keycode & 0xff,
    ])
  }

  async resetKeymap(): Promise<void> {
    await this.command(ViaCommand.DynamicKeymapReset)
  }

  private async readBuffer(command: number, total: number): Promise<Uint8Array> {
    const out = new Uint8Array(total)
    for (let offset = 0; offset < total; offset += BUFFER_CHUNK) {
      const size = Math.min(BUFFER_CHUNK, total - offset)
      const r = await this.command(command, [offset >> 8, offset & 0xff, size], 3)
      out.set(r.subarray(4, 4 + size), offset)
    }
    return out
  }

  private async writeBuffer(command: number, data: Uint8Array, start = 0): Promise<void> {
    for (let i = 0; i < data.length; i += BUFFER_CHUNK) {
      const chunk = data.subarray(i, i + BUFFER_CHUNK)
      const offset = start + i
      await this.command(command, [offset >> 8, offset & 0xff, chunk.length, ...chunk])
    }
  }

  /** Reads the whole keymap: keycodes[layer][row][col]. */
  async readKeymap(layers: number, rows: number, cols: number): Promise<number[][][]> {
    const bytes = await this.readBuffer(ViaCommand.DynamicKeymapGetBuffer, layers * rows * cols * 2)
    const keymap: number[][][] = []
    for (let l = 0; l < layers; l++) {
      const layer: number[][] = []
      for (let r = 0; r < rows; r++) {
        const row: number[] = []
        for (let c = 0; c < cols; c++) row.push(be16(bytes, ((l * rows + r) * cols + c) * 2))
        layer.push(row)
      }
      keymap.push(layer)
    }
    return keymap
  }

  /** Writes whole layers at once, e.g. when importing a saved layout. */
  async writeKeymap(keymap: number[][][]): Promise<void> {
    const flat = keymap.flat(2)
    const bytes = new Uint8Array(flat.length * 2)
    flat.forEach((kc, i) => {
      bytes[i * 2] = kc >> 8
      bytes[i * 2 + 1] = kc & 0xff
    })
    await this.writeBuffer(ViaCommand.DynamicKeymapSetBuffer, bytes)
  }

  async getEncoder(layer: number, encoder: number, clockwise: boolean): Promise<number> {
    const r = await this.command(
      ViaCommand.DynamicKeymapGetEncoder,
      [layer, encoder, clockwise ? 1 : 0],
      3,
    )
    return be16(r, 4)
  }

  async setEncoder(
    layer: number,
    encoder: number,
    clockwise: boolean,
    keycode: number,
  ): Promise<void> {
    await this.command(ViaCommand.DynamicKeymapSetEncoder, [
      layer,
      encoder,
      clockwise ? 1 : 0,
      keycode >> 8,
      keycode & 0xff,
    ])
  }

  async getMacroCount(): Promise<number> {
    const r = await this.command(ViaCommand.MacroGetCount, [], 0)
    return r[1] ?? 0
  }

  async getMacroBufferSize(): Promise<number> {
    const r = await this.command(ViaCommand.MacroGetBufferSize, [], 0)
    return be16(r, 1)
  }

  readMacroBuffer(size: number): Promise<Uint8Array> {
    return this.readBuffer(ViaCommand.MacroGetBuffer, size)
  }

  /**
   * Writes the macro buffer. The firmware ignores macros while the buffer's last byte isn't 0, so that is written
   * first (as non-zero) and last, so an interrupted write never leaves half a macro to run.
   */
  async writeMacroBuffer(data: Uint8Array, bufferSize: number): Promise<void> {
    if (data.length > bufferSize)
      throw new ViaError('The macros do not fit in the keyboard’s macro memory')
    const last = bufferSize - 1
    await this.writeBuffer(ViaCommand.MacroSetBuffer, Uint8Array.of(0xff), last)
    await this.writeBuffer(ViaCommand.MacroSetBuffer, data.subarray(0, Math.min(data.length, last)))
    await this.writeBuffer(ViaCommand.MacroSetBuffer, Uint8Array.of(0), last)
  }

  async resetMacros(): Promise<void> {
    await this.command(ViaCommand.MacroReset)
  }

  async getCustomValue(channel: number, valueId: number, length: number): Promise<number[]> {
    const r = await this.command(ViaCommand.CustomGetValue, [channel, valueId], 2)
    return Array.from(r.subarray(3, 3 + length))
  }

  async setCustomValue(channel: number, valueId: number, value: number[]): Promise<void> {
    await this.command(ViaCommand.CustomSetValue, [channel, valueId, ...value])
  }

  async saveCustom(channel: number): Promise<void> {
    await this.command(ViaCommand.CustomSave, [channel])
  }
}
