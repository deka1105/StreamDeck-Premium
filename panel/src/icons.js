// Line icons for the panel's own words (never for a user's tile face).
// 24×24, stroke 1.5, drawn in currentColor. Our own paths.

const P = {
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
  dot: '<circle cx="12" cy="12" r="2"/>',
  nozzle: '<path d="M8 3h8v6l-2 3h-4l-2-3z"/><path d="M12 12v4"/><path d="M10 20h4"/>',
  bed: '<rect x="3" y="14" width="18" height="4" rx="1"/><path d="M7 10h10"/>',
  chamber: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16"/>',
  speed: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-5"/>',
};

export function icon(name, cls = "") {
  return `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true">${P[name] ?? P.dot}</svg>`;
}
