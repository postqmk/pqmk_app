# PQMK configurator

A browser app for configuring keyboards that run [PQMK](../pqmk_firmware), the Post Quantum Mechanical Keyboard fork
of QMK: a modern take on via.app. It runs entirely in the browser and talks to the keyboard over WebHID (Chrome, Edge
and other Chromium browsers), by USB or through the keyboard's 2.4 GHz dongle.

## Connecting a keyboard

VIA keyboards need protocol 12 or later and a VIA v3
definition. The app bundles definitions from `src/definitions/` and remembers imported files in the browser.
A dongle with different USB IDs can use the keyboard’s VIA definition.

## Editing

- **Keymap** supports layers, encoder actions, layout options, tap and hold actions, undo, redo and VIA layout
  files. VIA edits go straight to the keyboard. Export before replacing a layout.
- **Macros** edits VIA-format macros as steps or text.
- **Lighting** uses the VIA menus with automatic saving.
- **Scripts** compiles SuperLumi source and uploads compiled `.slb` files.
- **Settings** shows keyboard details, keymap reset, VIA definition controls and colour themes.

## The SuperLumi compiler

The Scripts page compiles with the firmware's own compiler (`lib/python/qmk/superlumi`), built to WebAssembly by
[py2wasm](https://github.com/wasmerio/py2wasm) (Nuitka with a WASI build of CPython) and run in a worker:

```sh
scripts/build_compiler.sh [path/to/pqmk_firmware]
```

This writes `src/superlumi/wasm/slumic.wasm` (about 10 MB, 3 MB gzipped), which isn't in the repository. It needs
Python 3.11, the only version py2wasm supports (set `PYTHON311` if it isn't `python3.11`); the first run installs
py2wasm in `node_modules/.cache/py2wasm` and downloads the WASI SDK. It takes a few minutes. The app loads the module
on the first compile.

Rebuild the module after updating the firmware compiler, then run `npm run test:unit -- --run slumic`.
The tests compare a script using the four PQP byte inputs (`host0` through `host3`) with native compiler output.
Older compilers can use the same bytecode version and still reject these names.

Without the file the app has no compiler: Compile and Upload & run stay disabled, and scripts compiled with
`pqmk superlumi-compile` can be uploaded with **Upload .slb…**. `src/superlumi/compiler.ts` is where a compiler plugs
in.

## Updating PQP

The checked-in TypeScript client and command bindings come from the firmware. After building the R87 Pro
`pqp` keymap, refresh the client and the development simulator’s description from the same checkout.

```sh
firmware=../pqmk-pqp
cp "$firmware/data/pqp/client.ts" "$firmware/data/pqp/bindings.ts" src/pqp/firmware/
cp "$firmware/.build/obj_royal_kludge_r87pro_tri_mode_pqp/src/pqp_meta.json" src/dev/r87-pqp.json
```

## Keycodes

`src/keycodes/spec.generated.ts` is generated from the firmware's keycode spec:

```sh
python3 scripts/gen_keycodes.py [path/to/pqmk_firmware]
```

## Development

```sh
npm install
npm run dev          # development server; "Use the simulator" stands in for a keyboard
npm run test:unit    # Vitest
npm run type-check
npm run lint         # oxlint and ESLint
npm run format       # Prettier
npm run build        # type-check and production build
```

Open `/?simulate=keymap` to connect the simulated keyboard in development.

## License

The PQMK configurator is licensed under the [GNU General Public License](LICENSE), version 2 or,
at your option, any later version (`GPL-2.0-or-later`).
