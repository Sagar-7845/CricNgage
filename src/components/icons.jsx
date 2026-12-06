// Small inline SVG icons (stroke, currentColor). Decorative: buttons carry their own labels.
const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false };
const make = (d) => function Icon({ size = 24 }) {
  return (
    <svg {...base} width={size} height={size}>
      {d}
    </svg>
  );
};

export const IconHome = make(<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />);
export const IconMatch = make(<><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4M7 10h3M7 13h6" /></>);
export const IconPlay = make(<><circle cx="12" cy="12" r="8" /><path d="M5.5 8.5c3 1 5 3.500 6.500 7.500M18.500 8.500c-3 1-5 3.500-6.500 7.500" /></>);
export const IconCalls = make(<><rect x="5" y="4" width="14" height="17" rx="2" /><path d="m9 11 2 2 4-4M9 17h6" /></>);
export const IconRoom = make(<><circle cx="9" cy="9" r="3" /><circle cx="17" cy="10" r="2.500" /><path d="M3.500 19c.5-3 2.500-4.500 5.500-4.500s5 1.500 5.500 4.500M15 15c3-.5 5 .700 5.500 4" /></>);
export const IconSettings = make(<><circle cx="12" cy="12" r="3" /><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800" /></>);
export const IconInfo = make(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>);
export const IconTour = make(<><path d="M6 21V4M6 5h11l-2.500 4L17 13H6" /></>);
export const IconRestart = make(<><path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v5h5" /></>);
export const IconExit = make(<><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" /></>);
export const IconTimeline = make(<><path d="M3 12h18M7 8v8M12 6v12M17 9v6" /></>);
export const IconChevron = make(<path d="m9 6 6 6-6 6" />);
export const IconChat = make(<path d="M4 5h16v11H9l-5 4z" />);
