# /// script
# requires-python = ">=3.10"
# dependencies = ["unicorn==2.1.4", "pyelftools==0.33"]
# ///
"""Bridge the app integration test to the R87 firmware's Linker test harness."""

import sys
import time
from pathlib import Path

from unicorn import UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2, UC_ARM_REG_PC, UC_ARM_REG_LR

sys.path.insert(0, str(Path.cwd() / 'tests/pqp'))
from linker import PowerLinker

# The firmware performs its own map conversion, upload checks and commit.
# Only replace the EEPROM driver, so no flash emulation is needed.
nvm = bytearray(4096)


def eeprom(cpu, address, size, name):
    a, b, count = [cpu.reg_read(reg) for reg in (UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2)]
    if name == 'eeprom_read_byte':
        cpu.reg_write(UC_ARM_REG_R0, nvm[a])
    elif name == 'eeprom_update_byte':
        nvm[a] = b & 255
    elif name == 'eeprom_read_block':
        cpu.mem_write(a, bytes(nvm[b:b + count]))
    elif name == 'eeprom_update_block':
        nvm[b:b + count] = cpu.mem_read(a, count)
    cpu.reg_write(UC_ARM_REG_PC, cpu.reg_read(UC_ARM_REG_LR))


io = PowerLinker()
for symbol in ('eeprom_read_byte', 'eeprom_update_byte', 'eeprom_read_block', 'eeprom_update_block'):
    address = io.symbols[symbol] & ~1
    io.machine.hook_add(UC_HOOK_CODE, eeprom, symbol, address, address)

io.battery = 64
io.machine.mem_write(io.symbols['bt_profile'], b'\x02')
start = time.monotonic()
initial = io.now
for packet in sys.stdin:
    if packet.strip() == 'chord':
        io.chord()
        continue
    report = bytes.fromhex(packet)
    if report[4:6] == b'\x00\x0a':
        io.idle(0.1)
    io.now = max(io.now, initial + round((time.monotonic() - start) * 1000))
    print(io.exchange(report).hex(), flush=True)
