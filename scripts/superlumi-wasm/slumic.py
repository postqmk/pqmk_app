"""The SuperLumi compiler as a WASI program: a JSON request on stdin, a JSON result on stdout.

Request: {"source": "...", "filename": "chomper.slumi", "range": 100}
Result:  {"image": "<hex>"} or {"error": {"line": 1, "col": 1, "message": "..."}}

Built by scripts/build_compiler.sh. The lines below tell Nuitka to leave out standard library modules that are only
imported inside functions the compiler never calls.
"""
# Keep the resolver as Python bytecode. py2wasm 2.6.3 traps in getset_get when
# CPython's staticmethod reads metadata from Nuitka's compiled Resolver.picked.
# nuitka-project: --noinclude-custom-mode=qmk.superlumi.resolve:bytecode
# nuitka-project: --nofollow-import-to=importlib.metadata,importlib.resources,importlib.readers,importlib.util
# nuitka-project: --nofollow-import-to=importlib.abc,importlib._abc,email,tarfile,zipfile,shutil,subprocess,argparse
# nuitka-project: --nofollow-import-to=logging,hashlib,decimal,_pydecimal,fractions,statistics,random,pickle
# nuitka-project: --nofollow-import-to=_compat_pickle,datetime,calendar,_strptime,tempfile,bz2,lzma,gzip,_compression
# nuitka-project: --nofollow-import-to=csv,ipaddress,urllib,pathlib,typing,tracemalloc,gettext,selectors,signal
# nuitka-project: --nofollow-import-to=py_compile,textwrap,fnmatch,base64,bisect,heapq,copy,numbers,threading
# nuitka-project: --nofollow-import-to=_threading_local,traceback,string,contextvars,weakref,_weakrefset,_py_abc,ntpath
import json
import sys

from qmk.superlumi.language import compile_source
from qmk.superlumi.nodes import CompileError


def main():
    request = json.loads(sys.stdin.read())
    try:
        image = compile_source(request['source'], request.get('filename', '<script>'), request.get('range', 100))
        result = {'image': image.to_bytes().hex()}
    except CompileError as e:
        result = {'error': {'line': e.line, 'col': e.col, 'message': e.message}}
    sys.stdout.write(json.dumps(result))


main()
