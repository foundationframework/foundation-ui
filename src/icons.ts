'use client';
// @ottili/foundation-ui — subpath "./icons"
//
// The Ottili icon set: original line drawings on a 24 x 24 grid, rounded caps and joins,
// `currentColor` only, rendered as inline SVG elements (no innerHTML, no inline style, no request).
// Licence: Apache-2.0 with the package (see ICONS-LICENSE.md); no third-party drawings.
//
// One weight across sizes: the stroke is chosen per size so that 16, 20 and 24 px icons all
// render a ~1.5 px line. A 16 px icon drawn with the 24 px stroke would look thin and grey — the
// "thin grey icons" the references reject.
//
// An icon is decorative unless it is given a `label`; then it is `role="img"` with that name.
// A control that shows only an icon still takes its name from the control (IconButton's
// `labelKey`), never from the icon.

import { createElement, type ReactElement } from 'react';
import { classNames as cx } from './classnames.js';

export const MODULE_ID = 'ottili.foundation.ui/icons' as const;

type Shape = readonly [tag: 'path' | 'circle' | 'rect' | 'line' | 'polyline', attrs: Readonly<Record<string, string | number>>];

const p = (d: string): Shape => ['path', { d }];
const c = (cx: number, cy: number, r: number): Shape => ['circle', { cx, cy, r }];
const dot = (cx: number, cy: number, r = 1.1): Shape => ['circle', { cx, cy, r, fill: 'currentColor', stroke: 'none' }];
const r = (x: number, y: number, width: number, height: number, rx = 2): Shape => ['rect', { x, y, width, height, rx }];
const l = (x1: number, y1: number, x2: number, y2: number): Shape => ['line', { x1, y1, x2, y2 }];

const SET = {
  home: [p('M4 10.5 12 4l8 6.5'), p('M6 9v10.25c0 .41.34.75.75.75H10v-5.5h4V20h3.25c.41 0 .75-.34.75-.75V9')],
  inbox: [p('M4 13.5 6.2 5.6A1.5 1.5 0 0 1 7.65 4.5h8.7a1.5 1.5 0 0 1 1.45 1.1L20 13.5'), p('M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5h-4.5l-1 2h-5l-1-2Z')],
  building: [r(5, 3.5, 10, 17, 1.5), p('M15 9.5h3.5a.5.5 0 0 1 .5.5v10.5'), p('M8.5 7.5h3M8.5 11h3M8.5 14.5h3'), p('M9.5 20.5v-2.5h1v2.5'), l(3.5, 20.5, 20.5, 20.5)],
  users: [c(9, 8.5, 3.25), p('M3.5 19.5c.6-3 2.8-4.75 5.5-4.75s4.9 1.75 5.5 4.75'), p('M15.5 5.6a3.25 3.25 0 0 1 0 5.8'), p('M17.25 14.9c1.6.6 2.75 2.2 3.25 4.6')],
  user: [c(12, 8, 3.75), p('M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6')],
  pipeline: [r(3.5, 4.5, 4.5, 15, 1.5), r(9.75, 4.5, 4.5, 10, 1.5), r(16, 4.5, 4.5, 6, 1.5)],
  handshake: [p('M3 11.5 6.5 8l3 1 2.5-2 3 .5L19 11'), p('M3 11.5 8 16.5a1.5 1.5 0 0 0 2.1 0l.4-.4'), p('M19 11l2-2'), p('m12.5 7-3 2.75a1.5 1.5 0 0 0 2 2.25l2-1.5 4.5 4'), p('m10.5 16 1.5 1.5a1.5 1.5 0 0 0 2.1 0l3.4-3.4')],
  document: [p('M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z'), p('M13.5 3.5V8.5h5'), p('M9 12.5h6M9 16h4')],
  receipt: [p('M6 3.5h12v17l-2-1.25-2 1.25-2-1.25-2 1.25-2-1.25-2 1.25Z'), p('M9 8h6M9 11.5h6M9 15h3.5')],
  invoice: [p('M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z'), p('M13.5 3.5V8.5h5'), p('m9 14 2 2 4-4.5')],
  box: [p('M12 3.5 19.5 7.5v9L12 20.5l-7.5-4v-9Z'), p('M4.5 7.5 12 11.5l7.5-4'), l(12, 11.5, 12, 20.5)],
  chart: [p('M4 4v15.25c0 .41.34.75.75.75H20'), p('M8 15.5v-3.5M12 15.5V8.5M16 15.5v-5.5')],
  'bar-chart': [p('M5 20V11M10 20V5M15 20v-7M20 20V9')],
  'line-chart': [p('M4 4v15.25c0 .41.34.75.75.75H20'), p('m7.5 14.5 3.5-4 3 2.5 5-6')],
  calendar: [r(4, 5.5, 16, 14.5, 2), l(4, 10, 20, 10), l(8.5, 3.5, 8.5, 7), l(15.5, 3.5, 15.5, 7)],
  palette: [p('M12 3.5c-4.7 0-8.5 3.4-8.5 7.9 0 4.3 3.3 7.6 7.5 7.6 1.3 0 2-.8 2-1.7 0-1.5-1.3-1.6-1.3-2.9 0-1 .8-1.7 1.8-1.7H16c2.5 0 4.5-1.7 4.5-4 0-3.2-3.6-5.2-8.5-5.2Z'), dot(7.5, 11), dot(10, 7.6), dot(14.5, 7.6)],
  settings: [c(12, 12, 3), p('M12 3.5v2.25M12 18.25v2.25M3.5 12h2.25M18.25 12h2.25M5.99 5.99l1.6 1.6M16.41 16.41l1.6 1.6M5.99 18.01l1.6-1.6M16.41 7.59l1.6-1.6')],
  search: [c(10.75, 10.75, 6.25), l(15.5, 15.5, 20, 20)],
  bell: [p('M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5Z'), p('M10 20.5a2.2 2.2 0 0 0 4 0')],
  plus: [l(12, 5, 12, 19), l(5, 12, 19, 12)],
  minus: [l(5, 12, 19, 12)],
  help: [c(12, 12, 8.5), p('M9.6 9.4a2.5 2.5 0 1 1 3.4 2.35c-.6.24-1 .8-1 1.45v.55'), dot(12, 16.6, 0.6)],
  close: [l(6, 6, 18, 18), l(18, 6, 6, 18)],
  'chevron-down': [p('m6.5 9.5 5.5 5.5 5.5-5.5')],
  'chevron-up': [p('m6.5 14.5 5.5-5.5 5.5 5.5')],
  'chevron-right': [p('m9.5 6.5 5.5 5.5-5.5 5.5')],
  'chevron-left': [p('m14.5 6.5-5.5 5.5 5.5 5.5')],
  'chevrons-up-down': [p('m8 9.5 4-4 4 4M8 14.5l4 4 4-4')],
  more: [dot(6, 12), dot(12, 12), dot(18, 12)],
  'more-vertical': [dot(12, 6), dot(12, 12), dot(12, 18)],
  check: [p('m5 12.5 4.5 4.5L19 7.5')],
  filter: [p('M4 5.5h16l-6 7.25V19l-4-1.75v-4.5Z')],
  sort: [p('M7.5 4.5v15M4 16l3.5 3.5L11 16M16.5 19.5v-15M13 8l3.5-3.5L20 8')],
  'sort-asc': [p('M12 19V5M6.5 10.5 12 5l5.5 5.5')],
  'sort-desc': [p('M12 5v14M6.5 13.5 12 19l5.5-5.5')],
  edit: [p('M14.5 5.5 18.5 9.5'), p('M4.5 19.5l1-4.5L15.75 4.75a1.77 1.77 0 0 1 2.5 0l1 1a1.77 1.77 0 0 1 0 2.5L9 18.5Z')],
  copy: [r(8.5, 8.5, 11.5, 11.5, 2), p('M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5')],
  share: [c(17.5, 6, 2.5), c(6.5, 12, 2.5), c(17.5, 18, 2.5), l(8.7, 10.8, 15.3, 7.2), l(8.7, 13.2, 15.3, 16.8)],
  trash: [p('M4.5 7h15'), p('M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2'), p('M6.5 7l.8 12.1a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7'), p('M10.25 11v6M13.75 11v6')],
  archive: [r(3.5, 4.5, 17, 4.5, 1.5), p('M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9'), l(10, 13, 14, 13)],
  download: [p('M12 4v11M7.5 10.5 12 15l4.5-4.5'), p('M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5')],
  upload: [p('M12 15V4M7.5 8.5 12 4l4.5 4.5'), p('M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5')],
  export: [p('M12 14V4M7.5 8.5 12 4l4.5 4.5'), p('M8 10H6.5A1.5 1.5 0 0 0 5 11.5v7A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16')],
  sparkle: [p('M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z'), p('M18.5 15.5c.25 1.6 1 2.35 2.5 2.5-1.5.25-2.25 1-2.5 2.5-.25-1.5-1-2.25-2.5-2.5 1.5-.15 2.25-.9 2.5-2.5Z')],
  clock: [c(12, 12, 8.5), p('M12 7.5V12l3 2')],
  history: [p('M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9'), p('M4.5 4.5V9H9'), p('M12 8v4l2.5 1.5')],
  mail: [r(3.5, 5.5, 17, 13, 2), p('m4 7 8 6 8-6')],
  phone: [p('M6.5 3.5h2.4l1.4 4.1-2 1.45a10.5 10.5 0 0 0 6.65 6.65l1.45-2 4.1 1.4v2.4a2 2 0 0 1-2.2 2C10.5 18.9 5.1 13.5 4.5 5.7a2 2 0 0 1 2-2.2Z')],
  'map-pin': [p('M12 20.5s6.5-5.4 6.5-10.5a6.5 6.5 0 0 0-13 0c0 5.1 6.5 10.5 6.5 10.5Z'), c(12, 10, 2.25)],
  link: [p('M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1'), p('M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1')],
  lock: [r(5, 10.5, 14, 10, 2), p('M8 10.5V8a4 4 0 0 1 8 0v2.5')],
  eye: [p('M3 12s3.3-6.5 9-6.5S21 12 21 12s-3.3 6.5-9 6.5S3 12 3 12Z'), c(12, 12, 2.75)],
  'eye-off': [p('M4 4l16 16'), p('M10.6 6.1A8.6 8.6 0 0 1 12 6c5.7 0 9 6 9 6a15.6 15.6 0 0 1-2.4 3.1'), p('M6.6 7.6C4.3 9.2 3 12 3 12s3.3 6 9 6a8.4 8.4 0 0 0 4.2-1.1'), p('M9.9 9.9a2.75 2.75 0 0 0 4.2 4.2')],
  alert: [p('M10.7 4.6 3.4 17.3A1.5 1.5 0 0 0 4.7 19.5h14.6a1.5 1.5 0 0 0 1.3-2.2L13.3 4.6a1.5 1.5 0 0 0-2.6 0Z'), l(12, 9.5, 12, 13.5), dot(12, 16.4, 0.6)],
  info: [c(12, 12, 8.5), l(12, 11, 12, 16.5), dot(12, 7.9, 0.6)],
  'check-circle': [c(12, 12, 8.5), p('m8.5 12.25 2.5 2.5 4.5-5')],
  'x-circle': [c(12, 12, 8.5), p('m9.25 9.25 5.5 5.5M14.75 9.25l-5.5 5.5')],
  'arrow-up': [p('M12 19V5M6.5 10.5 12 5l5.5 5.5')],
  'arrow-down': [p('M12 5v14M6.5 13.5 12 19l5.5-5.5')],
  'arrow-right': [p('M5 12h14M13.5 6.5 19 12l-5.5 5.5')],
  'arrow-left': [p('M19 12H5M10.5 6.5 5 12l5.5 5.5')],
  'trend-up': [p('m3.5 16.5 6-6 4 4 7-7'), p('M15 7.5h5.5V13')],
  'trend-down': [p('m3.5 7.5 6 6 4-4 7 7'), p('M15 16.5h5.5V11')],
  external: [p('M13.5 4.5h6v6M19.5 4.5l-8 8'), p('M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4')],
  sidebar: [r(3.5, 4.5, 17, 15, 2), l(9.5, 4.5, 9.5, 19.5)],
  menu: [p('M4 7h16M4 12h16M4 17h16')],
  command: [p('M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9Zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15Zm0 0v6m0 0h-6m6 0v2.5a2.5 2.5 0 1 0 2.5-2.5H15Zm-6 0v2.5A2.5 2.5 0 1 1 6.5 15H9Z')],
  keyboard: [r(3, 6, 18, 12, 2), p('M7 10h.01M10.33 10h.01M13.67 10h.01M17 10h.01M7 14h10')],
  key: [c(8, 15, 3.75), p('M10.75 12.25 19 4M15.5 7.5l2.5 2.5M17.25 5.75l2 2')],
  shield: [p('M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6Z'), p('m9 12 2.2 2.2L15.25 10')],
  store: [p('M4.5 9.5 5.75 4.5h12.5L19.5 9.5'), p('M4.5 9.5a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0'), p('M5.5 11.5V20h13v-8.5'), p('M10 20v-4.5h4V20')],
  records: [r(4, 4.5, 16, 15, 2), l(4, 9.5, 20, 9.5), l(9.5, 9.5, 9.5, 19.5)],
  commands: [p('m5.5 7.5 4 4.5-4 4.5'), l(12, 16.5, 18.5, 16.5)],
  pages: [p('M4.5 6.5h9M4.5 12h15M4.5 17.5h11')],
  star: [p('m12 3.75 2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.55l-5 2.65.95-5.6L3.9 9.65l5.6-.8Z')],
  'star-filled': [['path', { d: 'm12 3.75 2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.55l-5 2.65.95-5.6L3.9 9.65l5.6-.8Z', fill: 'currentColor' }]],
  coins: [p('M4.5 7c0-1.4 3.4-2.5 7.5-2.5s7.5 1.1 7.5 2.5-3.4 2.5-7.5 2.5S4.5 8.4 4.5 7Z'), p('M4.5 7v5c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5V7'), p('M4.5 12v5c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-5')],
  euro: [p('M17.5 6.5A7 7 0 0 0 6.6 9.5'), p('M17.5 17.5A7 7 0 0 1 6.6 14.5'), p('M4.5 10.25h9M4.5 13.75h9')],
  wallet: [p('M4.5 7.5v10a2 2 0 0 0 2 2h12a1 1 0 0 0 1-1v-3'), p('M19.5 11.5v-3a1 1 0 0 0-1-1h-13a1 1 0 0 1 0-3h11'), r(14.5, 11.5, 6, 4, 1.5)],
  trophy: [p('M8 4.5h8v5a4 4 0 0 1-8 0Z'), p('M8 6H5.5a2.5 2.5 0 0 0 2.5 4.5M16 6h2.5a2.5 2.5 0 0 1-2.5 4.5'), p('M12 13.5v3M8.5 20h7l-1-3.5h-5Z')],
  target: [c(12, 12, 8.5), c(12, 12, 5), dot(12, 12, 1.4)],
  task: [r(4, 4, 16, 16, 3), p('m8.5 12 2.5 2.5 4.5-5')],
  list: [p('M9 7h11M9 12h11M9 17h11'), dot(5, 7), dot(5, 12), dot(5, 17)],
  grip: [dot(9, 6), dot(15, 6), dot(9, 12), dot(15, 12), dot(9, 18), dot(15, 18)],
  bookmark: [p('M6.5 4.5h11v15.25L12 15.5l-5.5 4.25Z')],
  columns: [r(3.5, 4.5, 17, 15, 2), l(9.25, 4.5, 9.25, 19.5), l(14.75, 4.5, 14.75, 19.5)],
  refresh: [p('M19.5 12a7.5 7.5 0 0 1-13.2 4.9'), p('M4.5 12a7.5 7.5 0 0 1 13.2-4.9'), p('M18 3.5v4h-4M6 20.5v-4h4')],
  tag: [p('M3.5 12.1V4.5a1 1 0 0 1 1-1h7.6l8.4 8.4a1.5 1.5 0 0 1 0 2.1l-6.5 6.5a1.5 1.5 0 0 1-2.1 0Z'), dot(8, 8, 1.3)],
  paperclip: [p('m19 11.5-7.4 7.4a4.6 4.6 0 0 1-6.5-6.5l7.8-7.8a3 3 0 0 1 4.3 4.3l-7.7 7.7a1.5 1.5 0 0 1-2.1-2.1l7-7')],
  message: [p('M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5v-3.5h0a1 1 0 0 1-1-1Z')],
  note: [p('M5.5 4.5h13a1 1 0 0 1 1 1V14l-5.5 5.5H5.5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z'), p('M14 19.5V15a1 1 0 0 1 1-1h4.5'), p('M8 9h8M8 12.5h4')],
  folder: [p('M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17.5Z')],
  image: [r(3.5, 4.5, 17, 15, 2), c(9, 10, 1.75), p('m4 17.5 5-4.5 3.5 3 3-2.5 4.5 4')],
  video: [r(3.5, 6, 12, 12, 2), p('m15.5 10.5 5-3v9l-5-3')],
  music: [p('M9.5 17.5V6l10-2v11.5'), c(7, 17.5, 2.5), c(17, 15.5, 2.5)],
  grid: [r(4, 4, 6.5, 6.5, 1.5), r(13.5, 4, 6.5, 6.5, 1.5), r(4, 13.5, 6.5, 6.5, 1.5), r(13.5, 13.5, 6.5, 6.5, 1.5)],
  'file-zip': [p('M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z'), p('M13.5 3.5V8.5h5'), p('M9.5 6.5h1.5M11 9h-1.5M9.5 11.5h1.5'), r(9, 14, 2.5, 3.5, 0.75)],
  'file-sheet': [p('M14 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z'), p('M13.5 3.5V8.5h5'), r(8.5, 11.5, 7, 6, 0.75), p('M8.5 14.5h7M12 11.5v6')],
  'folder-plus': [p('M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17.5Z'), p('M12 11v5M9.5 13.5h5')],
  globe: [c(12, 12, 8.5), p('M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5Z')],
  'credit-card': [r(3, 5.5, 18, 13, 2), l(3, 10, 21, 10), l(6.5, 15, 10, 15)],
  logout: [p('M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4'), p('M10.5 16.5 6 12l4.5-4.5M6 12h9.5')],
  sun: [c(12, 12, 4), p('M12 2.75v2M12 19.25v2M4.75 12h-2M21.25 12h-2M6.9 6.9 5.5 5.5M18.5 18.5l-1.4-1.4M6.9 17.1l-1.4 1.4M18.5 5.5l-1.4 1.4')],
  moon: [p('M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z')],
  play: [p('M7.5 5.25v13.5a.75.75 0 0 0 1.15.63l10.5-6.75a.75.75 0 0 0 0-1.26L8.65 4.62a.75.75 0 0 0-1.15.63Z')],
  pause: [r(6.5, 5, 3.5, 14, 1), r(14, 5, 3.5, 14, 1)],
  stop: [r(6, 6, 12, 12, 2)],
  terminal: [r(3.5, 4.5, 17, 15, 2), p('m7.5 9.5 3 2.5-3 2.5M12.5 15h4')],
  code: [p('m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14')],
  diff: [p('M7 4.5v10M2 9.5h10'), p('M12 19.5h10'), r(13.5, 4.5, 7, 9.5, 1.5)],
  'git-branch': [c(6.5, 5.5, 2), c(6.5, 18.5, 2), c(17.5, 7.5, 2), p('M6.5 7.5v9M17.5 9.5c0 4-5.5 3.5-10 6.5')],
  bot: [r(4.5, 8, 15, 11.5, 3), p('M12 8V4.5'), dot(12, 4, 1.2), dot(9, 13.5, 1.3), dot(15, 13.5, 1.3), p('M2.5 13v2.5M21.5 13v2.5')],
  quote: [p('M9.5 7.5H6a1.5 1.5 0 0 0-1.5 1.5v3.5A1.5 1.5 0 0 0 6 14h2v1.5A2.5 2.5 0 0 1 5.5 18'), p('M19.5 7.5H16a1.5 1.5 0 0 0-1.5 1.5v3.5A1.5 1.5 0 0 0 16 14h2v1.5a2.5 2.5 0 0 1-2.5 2.5')],
  source: [p('M6 4.5h9l3.5 3.5v11.5H6Z'), p('M14.5 4.5V8.5h4'), c(11.5, 13.5, 2.5), p('m13.3 15.3 2 2')],
  scale: [p('M12 4v16M6.5 20h11M4 8h16'), p('M6 8 3.5 14a2.75 2.75 0 0 0 5 0Z'), p('M18 8l-2.5 6a2.75 2.75 0 0 0 5 0Z')],
  rocket: [p('M14.5 4.5c3-.9 4.9-.5 5 0 .5.1.9 2 0 5L13 16l-5-5Z'), p('M8 11 5 11.5 3.5 14l4 .5M13 16l-.5 3L10 20.5l-.5-4'), c(15.5, 8.5, 1.5)],
  activity: [p('M3.5 12h3.5l2.5-6 5 12 2.5-6h3.5')],
  layers: [p('m12 4 8.5 4.5L12 13 3.5 8.5Z'), p('m3.5 12.5 8.5 4.5 8.5-4.5'), p('m3.5 16.5 8.5 4.5 8.5-4.5')],
  'wifi-off': [p('M4 4l16 16'), p('M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 4.3-2.6M19 12.9a10 10 0 0 0-3.4-2.3M2 9.4a14.5 14.5 0 0 1 4-2.6M22 9.4A14.5 14.5 0 0 0 10.5 5.6'), dot(12, 19.5, 1.2)],
} as const satisfies Record<string, readonly Shape[]>;

/** Every icon name the set draws. */
export type IconName = keyof typeof SET;

export const ICON_NAMES: readonly IconName[] = Object.freeze(Object.keys(SET) as IconName[]);

/**
 * Names other Foundation modules already use for an icon (state presentations, older component
 * code), mapped onto the set. A product names icons by the set's names; these exist so nothing
 * that rendered a placeholder before renders nothing now.
 */
export const ICON_ALIASES: Readonly<Record<string, IconName>> = Object.freeze({
  company: 'building',
  file: 'document',
  spinner: 'refresh',
  partial: 'layers',
  offline: 'wifi-off',
  upgrade: 'rocket',
  approval: 'task',
  throttle: 'clock',
  maintenance: 'settings',
  degraded: 'alert',
  contract: 'document',
  conflict: 'diff',
  'read-only': 'eye',
  error: 'x-circle',
  dashboard: 'home',
  deals: 'pipeline',
  contacts: 'users',
  people: 'users',
  companies: 'building',
  quotes: 'document',
  invoices: 'receipt',
  products: 'box',
  reports: 'chart',
  tasks: 'task',
  emails: 'mail',
  customers: 'users',
  // Glyph names the Glyph primitive uses that IconButton and Icon must also draw.
  'caret-down': 'chevron-down',
  cross: 'close',
  dash: 'minus',
  ellipsis: 'more',
});

/** Resolve a name or alias to a drawable icon name, or null. */
export function resolveIconName(name: unknown): IconName | null {
  if (typeof name !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(SET, name)) return name as IconName;
  return ICON_ALIASES[name] ?? null;
}

/** Whether a string (for example a navigation item's `icon`) names an icon in the set. */
export function isIconName(name: unknown): name is IconName {
  return resolveIconName(name) !== null;
}

export type IconSize = 12 | 14 | 16 | 18 | 20 | 24;

/** The stroke that renders a ~1.5 px line at the given size (the drawings are on a 24 grid). */
export function iconStroke(size: number): number {
  return Math.round(Math.min(2.25, Math.max(1.6, (24 / size) * 1.5)) * 100) / 100;
}

export interface IconProps {
  readonly name: IconName | string;
  readonly size?: IconSize;
  /** Accessible name. Absent means decorative (`aria-hidden`). */
  readonly label?: string;
  readonly className?: string;
}

/**
 * One icon. Unknown names render nothing rather than a placeholder box: a missing icon is a
 * product bug to fix, and a grey square in its place is the defect the v1 audit started from.
 */
export function Icon(props: IconProps): ReactElement | null {
  const name = resolveIconName(props.name);
  if (name === null) return null;
  const size = props.size ?? 16;
  const shapes = SET[name] as readonly Shape[];
  return createElement(
    'svg',
    {
      className: cx('ottili-icon-svg', props.className),
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: iconStroke(size),
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      focusable: 'false',
      'data-icon': name,
      ...(props.label === undefined ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': props.label }),
    },
    ...shapes.map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs })),
  );
}
