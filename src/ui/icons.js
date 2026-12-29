// Inline SVG icon set (no external icon font / network dependency).

const STROKE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const FILL = 'viewBox="0 0 24 24" fill="currentColor"';

export const ICONS = {
  play: `<svg ${FILL}><path d="M8 5.2v13.6L19 12z"/></svg>`,
  pause: `<svg ${FILL}><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>`,
  trophy: `<svg ${STROKE}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 3M17 6h3a3 3 0 0 1-3 3"/></svg>`,
  timer: `<svg ${STROKE}><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.6 2.4M9.5 2h5M12 2v3.2M18.5 6.5l1.6-1.6"/></svg>`,
  flag: `<svg ${STROKE}><path d="M5 21V4M5 4h12l-2.4 4L17 12H5"/></svg>`,
  infinity: `<svg ${STROKE}><path d="M18.2 8.3c-2.4 0-3.8 1.9-6.2 3.7s-3.8 3.7-6.2 3.7a3.7 3.7 0 0 1 0-7.4c2.4 0 3.8 1.9 6.2 3.7s3.8 3.7 6.2 3.7a3.7 3.7 0 0 0 0-7.4z"/></svg>`,
  garage: `<svg ${STROKE}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.4-.6-.6-2.4 2.3-2.3z"/></svg>`,
  settings: `<svg ${STROKE}><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  back: `<svg ${STROKE}><path d="M19 12H5M12 19l-7-7 7-7"/></svg>`,
  arrowLeft: `<svg ${STROKE}><path d="M15 5l-7 7 7 7"/></svg>`,
  arrowRight: `<svg ${STROKE}><path d="M9 5l7 7-7 7"/></svg>`,
  chevronRight: `<svg ${STROKE}><path d="M9 5l7 7-7 7"/></svg>`,
  chevronUp: `<svg ${STROKE}><path d="M5 15l7-7 7 7"/></svg>`,
  coin: `<svg ${STROKE}><circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M14.8 9.2c-.6-.8-1.6-1.2-2.8-1.2-1.7 0-3 .9-3 2.1 0 2.8 6 1.4 6 3.9 0 1.2-1.3 2.1-3 2.1-1.3 0-2.4-.4-3-1.3"/></svg>`,
  home: `<svg ${STROKE}><path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/></svg>`,
  restart: `<svg ${STROKE}><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/></svg>`,
  lock: `<svg ${STROKE}><rect x="4.5" y="11" width="15" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg>`,
  check: `<svg ${STROKE}><path d="M4 12.5l5 5L20 6.5"/></svg>`,
  close: `<svg ${STROKE}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  bolt: `<svg ${FILL}><path d="M13.2 2 4.5 13.6h5.8L9.2 22l9.3-12.4h-6z"/></svg>`,
  brake: `<svg ${STROKE}><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/></svg>`,
  steering: `<svg ${STROKE}><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 12.2l4.4-5.2M12 12.2l-4.4-5.2"/><circle cx="12" cy="12.2" r="2"/></svg>`,
  gas: `<svg ${STROKE}><path d="M5 16l7-7 7 7M5 10l7-7 7 7"/></svg>`,
  wait: `<svg ${STROKE}><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`,
  road: `<svg ${STROKE}><path d="M7 3 4 21M17 3l3 18M12 4v3M12 10.5v3M12 17v3"/></svg>`,
  speed: `<svg ${STROKE}><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/></svg>`,
  spark: `<svg ${FILL}><path d="M12 2l1.9 6.4L20 10l-6.1 1.6L12 18l-1.9-6.4L4 10l6.1-1.6z"/></svg>`,
  info: `<svg ${STROKE}><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.6v.4"/></svg>`,
};

export function icon(name, cls = '') {
  return `<span class="ic${cls ? ' ' + cls : ''}" aria-hidden="true">${ICONS[name] || ''}</span>`;
}
