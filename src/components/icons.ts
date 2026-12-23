/** Icon paths from the design, drawn as 24×24 strokes. */
export const ICONS = {
  chip: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3',
  external: 'M5 19 19 5 M6 5h13v13',
  keymap:
    'M3 7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z M7 10h.01 M11 10h.01 M15 10h.01 M8 14h8',
  lighting:
    'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  scripts: 'M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 4l-4 16',
  macros: 'M4 6h16 M4 12h10 M4 18h7 M16 15l5 3-5 3z',
  settings: 'M4 6h10 M18 6h2 M16 4v4 M4 12h4 M12 12h8 M10 10v4 M4 18h12 M20 18h.01 M18 16v4',
  undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14 M16 16l5 5',
  check: 'M5 12l5 5 9-10',
  upload: 'M12 19V6 M6 11l6-6 6 6',
  plus: 'M12 5v14 M5 12h14',
  ccw: 'M4 12a8 8 0 1 0 2.3-5.7 M4 4v4h4',
  press: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16 M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  cw: 'M20 12a8 8 0 1 1-2.3-5.7 M20 4v4h-4',
  power: 'M3 6h15v12H3z M21 10v4 M6 9v6 M9 9v6 M12 9v6',
  usb: 'M9 3h6v5H9z M7 8h10v6a5 5 0 0 1-10 0z M12 19v2',
  close: 'M6 6l12 12 M18 6L6 18',
  download: 'M12 5v13 M6 12l6 6 6-6 M5 21h14',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  file: 'M6 3h8l4 4v14H6z M14 3v4h4',
  up: 'M12 19V5 M6 11l6-6 6 6',
  chevron: 'M9 6l6 6-6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  folder: 'M3 6h6l2 2h10v11H3z',
  edit: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  sparkle:
    'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5L18 18 M6 18l2.5-2.5 M15.5 8.5L18 6',
  alert: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
} as const

export type IconName = keyof typeof ICONS
