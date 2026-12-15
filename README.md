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
- **Scripts** edits SuperLumi source and uploads compiled `.slb` files.
- **Settings** shows keyboard details, keymap reset, VIA definition controls and colour themes.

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
