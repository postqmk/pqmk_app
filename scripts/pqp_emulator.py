# /// script
# requires-python = ">=3.10"
# dependencies = ["unicorn==2.1.4", "pyelftools==0.33"]
# ///
"""Bridge the app integration test to the R87 firmware's Linker test harness."""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / 'tests/pqp'))
from linker import reset_linker

# Share the initialized settings and emulated backing store with the firmware tests.
io = reset_linker()
io.call('battery_init')
io.sample(64)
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
