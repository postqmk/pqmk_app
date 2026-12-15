"""Copies a WebAssembly module without its custom sections (debug info and names): strip_wasm.py <in> <out>

The debug info is more than half of what py2wasm writes.
"""
import sys


def leb128(data, i):
    value = shift = 0
    while True:
        byte = data[i]
        i += 1
        value |= (byte & 0x7F) << shift
        shift += 7
        if byte < 0x80:
            return value, i


def strip(data):
    if data[:4] != b'\0asm':
        raise SystemExit('not a WebAssembly module')
    out = bytearray(data[:8])
    i = 8
    while i < len(data):
        size, start = leb128(data, i + 1)
        if data[i] != 0:
            out += data[i:start + size]
        i = start + size
    return bytes(out)


with open(sys.argv[1], 'rb') as f:
    stripped = strip(f.read())
with open(sys.argv[2], 'wb') as f:
    f.write(stripped)
