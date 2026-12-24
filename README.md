# PQMK configurator

A browser app for configuring keyboards that run [PQMK](../pqmk_firmware), the Post Quantum Mechanical Keyboard fork
of QMK: a modern take on via.app. It runs entirely in the browser and talks to the keyboard over WebHID (Chrome, Edge
and other Chromium browsers), by USB or through the keyboard's 2.4 GHz dongle.

## Connecting a keyboard

The configurator probes PQP first on the raw HID interface. If the keyboard ignores the probe or returns VIA’s
unhandled response, the app asks for the VIA version. Once a PQP keyboard answers, a discovery failure stops the
connection. Reconnect after flashing firmware or switching hosts.

PQP keyboards supply their own layout, custom keycodes and settings. The app verifies the description against the
digest in HELLO and reads the live keymap separately. VIA keyboards need protocol 12 or later and a VIA v3
definition. The app bundles definitions from `src/definitions/` and remembers imported files in the browser.
A dongle with different USB IDs can use the keyboard’s VIA definition.

## Editing

- **Keymap** supports layers, encoder actions, layout options, tap and hold actions, undo, redo and VIA layout
  files. VIA edits go straight to the keyboard. For PQP, make several edits and choose **Apply keymap**.
  Fixed keymaps are read-only. Export before replacing a layout. A PQP layout export includes macros when
  available, the board path and layout index. Importing a layout with macros uses one combined upload.
- **Macros** edits VIA-format macros as steps or text on either protocol.
- **Lighting** uses the VIA menus with automatic saving or the keyboard’s PQP settings with explicit per-setting
  Save and Revert. Brightness and the value channel of HSV share one byte.
- **Scripts** compiles SuperLumi source and uploads compiled `.slb` files. On PQP, keeping a script after restart
  requires a second confirmation after the script starts.
- **Power** appears on boards advertising PQP power status. Refresh reads the current host, retained Bluetooth
  slot, last battery sample, charge state, power state and last wake reason. The sample can be stale on USB.
  The sleep timer applies until restart. Switching or pairing closes the session. Pairing can replace a bond.
  The R87 Pro selector can veto a change. On the Sink87G the override lasts until the next switch change or
  restart. Return to USB with Fn + 5 to configure it again.
- **Settings** shows keyboard details, keymap reset when available, VIA definition controls and additional PQP
  controls such as tapping term and board-specific indicators.

For a confirmed operation, wait for the app to ask before pressing the blinking keys. Any other key cancels.
The configurator checks the staged bytes before prompting for an upload and reads back map and macro writes.
If the connection drops during a write, reconnect and check the keyboard before trying again.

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
firmware=../pqmk_firmware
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

Open `/?simulate=keymap` for VIA or `/?simulate=pqp` for PQP. For a particular page, try
`/?simulate=power&protocol=pqp`. Both simulators run only in development and confirm automatically.

To include the R87 Pro firmware integration test, build `royal_kludge/r87pro_tri_mode:pqp` in the firmware
checkout and run the following command with `uv` installed. It exercises the compiled ARM firmware with the
firmware’s Linker harness, simulated EEPROM and a simulated confirmation chord.

```sh
PQP_TEST_FIRMWARE=../pqmk_firmware npm run test:unit -- --run
```

## Showcase mode

Run `npm run build:showcase` to include links to the [firmware](https://github.com/postqmk/pqmk_firmware)
and [configurator](https://github.com/postqmk/pqmk_app) repositories on the connection screen and in Settings.
Use `npm run dev -- --mode showcase` to preview them locally.

The default `npm run build` omits the links. Both builds write to `dist/` and work on any hostname.

## Serving the configurator with nginx

Deploy the contents of `dist/` from either build to the site root. For a configurator hosted at `/`,
add these directives to the HTTPS `server` block. Adjust `root` to the directory containing `index.html`.

```nginx
root /srv/pqmk;
index index.html;

location /assets/ {
    try_files $uri =404;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

Vue Router uses HTML5 history. Opening or refreshing `/scripts` or `/settings` loads `index.html` so Vue can
handle the URL. Missing files under `/assets/` still return 404. Routes that require a keyboard, such as
`/keymap`, redirect to the connection screen until the keyboard is ready.

## License

The PQMK configurator is licensed under the [GNU General Public License](LICENSE), version 2 or,
at your option, any later version (`GPL-2.0-or-later`).
