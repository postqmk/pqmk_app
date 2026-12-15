"""Runs py2wasm with less of the standard library: py2wasm_build.py <script.py> -o <out.wasm>

Nuitka puts every standard library module it can import into the program, on top of the ones the program imports,
and with them everything CPython imports at startup, which includes all 120 codecs. This leaves out the first and
keeps only the UTF-8, ASCII and Latin-1 codecs of the second, which takes about 2 MB off the program.

Run it with -S, -X frozen_modules=off and PYTHONHASHSEED=0: otherwise Nuitka starts itself again in a new process,
which loses the changes.
"""
import sys

import nuitka.freezer.ImportDetection as ImportDetection
from nuitka.__main__ import py2wasm

CODECS = {'encodings', 'encodings.aliases', 'encodings.utf_8', 'encodings.ascii', 'encodings.latin_1'}
startup_imports = ImportDetection._detectEarlyImports


def keep(name):
    if name.startswith('encodings'):
        return name in CODECS
    return not name.startswith('_codecs_')


def early_imports():
    # Nuitka's ModuleName refuses str methods such as startswith, so compare plain strings
    return {name for name in startup_imports() if keep(str(name))}


ImportDetection._detectStdlibAutoInclusionModules = lambda: set()
ImportDetection._detectEarlyImports = early_imports
sys.exit(py2wasm())
