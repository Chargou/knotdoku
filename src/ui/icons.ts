const SVG_ATTRIBUTES =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  back: `<svg ${SVG_ATTRIBUTES}><path d="M15 5l-7 7 7 7"/></svg>`,
  options: `<svg ${SVG_ATTRIBUTES}><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M3.5 9h17M3.5 15h17M9 3.5v17M15 3.5v17"/><rect x="3.5" y="3.5" width="5.5" height="5.5" fill="currentColor" stroke="none"/><rect x="9" y="9" width="6" height="6" fill="currentColor" stroke="none"/><rect x="15" y="15" width="5.5" height="5.5" fill="currentColor" stroke="none"/></svg>`,
  size: `<svg ${SVG_ATTRIBUTES}><path d="M9 3.5H5.5a2 2 0 00-2 2V9M15 3.5h3.5a2 2 0 012 2V9M9 20.5H5.5a2 2 0 01-2-2V15M15 20.5h3.5a2 2 0 002-2V15"/></svg>`,
  help: `<svg ${SVG_ATTRIBUTES}><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.2a2.5 2.5 0 015 0c0 1.6-2.5 1.9-2.5 3.6"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/></svg>`,
  pin: `<svg ${SVG_ATTRIBUTES}><path d="M8.5 3h7l-1.2 6H9.7z" fill="currentColor" stroke="none"/><path d="M12 9l2.4 9"/></svg>`,
  cross: `<svg ${SVG_ATTRIBUTES}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>`,
  hint: `<svg ${SVG_ATTRIBUTES}><path d="M9 17.5h6M10 20.5h4M12 3a6 6 0 00-3.2 11.1v1.4h6.4v-1.4A6 6 0 0012 3z"/></svg>`,
  undo: `<svg ${SVG_ATTRIBUTES}><path d="M4 5v6h6"/><path d="M4.8 11a8 8 0 111.7 6.2"/></svg>`,
  redo: `<svg ${SVG_ATTRIBUTES}><path d="M20 5v6h-6"/><path d="M19.2 11a8 8 0 10-1.7 6.2"/></svg>`,
  left: `<svg ${SVG_ATTRIBUTES}><path d="M15 5l-7 7 7 7"/></svg>`,
  down: `<svg ${SVG_ATTRIBUTES}><path d="M5 9l7 7 7-7"/></svg>`,
  right: `<svg ${SVG_ATTRIBUTES}><path d="M9 5l7 7-7 7"/></svg>`,
  up: `<svg ${SVG_ATTRIBUTES}><path d="M12 19V5M5 12l7-7 7 7"/></svg>`,
  restart: `<svg ${SVG_ATTRIBUTES}><path d="M4 12a8 8 0 101.8-5"/><path d="M4 4v5h5"/></svg>`,
  newGame: `<svg ${SVG_ATTRIBUTES}><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M12 8v8M8 12h8"/></svg>`,
  solution: `<svg ${SVG_ATTRIBUTES}><path d="M5 3v18l7-4 7 4V3z"/><path d="M9 9l2 2 4-4"/></svg>`,
  load: `<svg ${SVG_ATTRIBUTES}><path d="M4 7a2 2 0 012-2h4l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2z"/></svg>`,
  save: `<svg ${SVG_ATTRIBUTES}><path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/></svg>`,
  share: `<svg ${SVG_ATTRIBUTES}><circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 11l8-4M8 13l8 4"/></svg>`,
  settings: `<svg ${SVG_ATTRIBUTES}><circle cx="12" cy="12" r="3"/><path d="M12 2.8v3M12 18.2v3M4.2 7l2.6 1.5M17.2 15.5l2.6 1.5M4.2 17l2.6-1.5M17.2 8.5l2.6-1.5"/></svg>`,
  download: `<svg ${SVG_ATTRIBUTES}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/></svg>`,
  packs: `<svg ${SVG_ATTRIBUTES}><rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/></svg>`,
  import: `<svg ${SVG_ATTRIBUTES}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/></svg>`,
  trash: `<svg ${SVG_ATTRIBUTES}><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6"/></svg>`,
  shuffle: `<svg ${SVG_ATTRIBUTES}><path d="M4 7h2.5c4.5 0 5.5 10 10 10H20M4 17h2.5c1.7 0 2.9-1.4 4-3.2M13.5 9.2C14.6 8.1 15.7 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3"/></svg>`,
  check: `<svg ${SVG_ATTRIBUTES}><path d="M5 12.5l4.5 4.5L19 7"/></svg>`,
  close: `<svg ${SVG_ATTRIBUTES}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = ICONS[name];
  return span;
}
