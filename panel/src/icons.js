// Line icons for the panel's own words and buttons (never for a user's tile or
// shortcut face, which stays whatever the user chose). 24×24, stroke 1.5,
// drawn in currentColor. Our own simple paths.

const P = {
  // status / lists
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  dot: '<circle cx="12" cy="12" r="2"/>',
  warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  // transport
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  playpause: '<path d="M4 5v14l9-7z"/><path d="M17 5v14M21 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  prev: '<path d="M19 20 9 12l10-8z"/><path d="M5 5v14"/>',
  next: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
  restart: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  record: '<circle cx="12" cy="12" r="6"/>',
  // audio / meeting
  volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  volumeLow: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
  volumeX: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  micOff: '<path d="M3 3l18 18"/><path d="M9 9v2a3 3 0 0 0 5 2.2M15 9.3V6a3 3 0 0 0-5.7-1.3"/><path d="M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10V5.5a1.5 1.5 0 0 1 3 0V13"/><path d="M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L4.3 14a1.5 1.5 0 0 1 2.4-1.8L8 14"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  phoneOff: '<path d="M3 3l18 18"/><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 1.6 2.4M13.7 14.6A11 11 0 0 0 13.5 14.5L15 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  broadcast: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 16.2a6 6 0 0 0 0-8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 19.1a10 10 0 0 0 0-14.2"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  // system / power
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  power: '<path d="M12 3v9"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-5"/>',
  leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19 13 11"/>',
  scale: '<path d="M12 4v16M5 20h14M6 8h12"/><path d="m6 8-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>',
  send: '<path d="M21 3 3 10l7 3 3 7z"/><path d="m10 13 4-4"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  // printers
  nozzle: '<path d="M8 3h8v6l-2 3h-4l-2-3z"/><path d="M12 12v4"/><path d="M10 20h4"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  // smart home
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  fan: '<circle cx="12" cy="12" r="1.5"/><path d="M12 10.5C12 6 13 3 15.5 3S18 6 13.3 11M13.5 12c4.5 0 7.5 1 7.5 3.5S18 18 13 13.3M12 13.5c0 4.5-1 7.5-3.5 7.5S6 18 10.7 13M10.5 12C6 12 3 11 3 8.5S6 6 11 10.7"/>',
  blinds: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 8h16M4 12h16M4 16h16"/>',
  thermo: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>',
  sensor: '<circle cx="12" cy="12" r="3"/><path d="M7 7a7 7 0 0 0 0 10M17 17a7 7 0 0 0 0-10"/>',
  scene: '<path d="M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="m4 9 2.5-4.5L20 5 18 9"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  heat: '<path d="M8 4c-2 3 2 4 0 7M12 4c-2 3 2 4 0 7M16 4c-2 3 2 4 0 7"/><path d="M4 15h16v4H4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  button: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8a4 4 0 0 1-.5 10z"/>',
  broom: '<path d="M14 3 9 12M5 13l8 4-1 4-9-3z"/><path d="M7 14 3 21"/>',
  // weather
  cloudSun: '<path d="M12 4v1M6.3 6.3l.7.7M4 12h1M17.7 6.3l-.7.7"/><path d="M8.5 11a3.5 3.5 0 0 1 6.6-1.7"/><path d="M9 20a3.5 3.5 0 0 1-.4-7A5 5 0 0 1 18 12a3 3 0 0 1-.3 8z"/>',
  cloudMoon: '<path d="M14 3.5a4 4 0 0 0 5.5 5.5A4.5 4.5 0 1 1 14 3.5z"/><path d="M8 20a3.5 3.5 0 0 1-.4-7A5 5 0 0 1 17 12a3 3 0 0 1-.3 8z"/>',
  fog: '<path d="M4 10h16M3 14h18M6 18h12"/><path d="M7 6h10"/>',
  drizzle: '<path d="M7 15a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 5a4 4 0 0 1-.5 10z"/><path d="M9 18v1M13 18v1M15 20v1M11 20v1"/>',
  rain: '<path d="M7 15a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 5a4 4 0 0 1-.5 10z"/><path d="m9 17-1 3M13 17l-1 3M17 17l-1 3"/>',
  snow: '<path d="M7 15a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 5a4 4 0 0 1-.5 10z"/><path d="M8 19h.01M12 19h.01M16 19h.01M10 21h.01M14 21h.01"/>',
  storm: '<path d="M7 15a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 5a4 4 0 0 1-.5 10z"/><path d="m12 14-2 4h4l-2 4"/>',
};

export function icon(name, cls = "") {
  return `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true">${P[name] ?? P.dot}</svg>`;
}

export const hasIcon = (name) => Object.prototype.hasOwnProperty.call(P, name);
