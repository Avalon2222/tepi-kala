import type { SVGProps } from "react";

const base = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

type Props = SVGProps<SVGSVGElement>;

/** The cafe's mark: a sun setting on the horizon, "tepi kala". */
export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#2a1d14" />
      <path d="M12 29a12 12 0 0 1 24 0" fill="#e9a15b" />
      <path d="M9 29h30" stroke="#f6ecdd" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 35h20M19 40.5h10" stroke="#f6ecdd" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

export const IconSend = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const IconClock = (props: Props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);
export const IconPin = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
);
export const IconChair = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M7 12V5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V12M5.5 12h13v3.5h-13zM7 15.5V20M17 15.5V20" />
  </svg>
);
export const IconCheck = (props: Props) => (
  <svg {...base} {...props}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const IconReset = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4.5v3.8h3.8" />
  </svg>
);
export const IconChat = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M20 11.5a7.5 7.5 0 0 1-10.8 6.7L4.5 19.5l1.4-4.3A7.5 7.5 0 1 1 20 11.5Z" />
  </svg>
);
export const IconCup = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2M11.5 3.5v2" />
  </svg>
);
export const IconInbox = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M4 13.5 6.3 5.8A1.5 1.5 0 0 1 7.7 4.8h8.6a1.5 1.5 0 0 1 1.4 1L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18zM4 13.5h4.5l1 2.5h5l1-2.5H20" />
  </svg>
);
export const IconArrowUp = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M7 17 17 7M9 7h8v8" />
  </svg>
);
export const IconCopy = (props: Props) => (
  <svg {...base} {...props}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </svg>
);
export const IconWhatsApp = (props: Props) => (
  <svg {...base} {...props}>
    <path d="M20 11.8a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.8Z" />
    <path d="M9.3 8.8c.300 2.8 2.2 4.9 5.2 5.7l1.1-1.3-1.7-1-.8.7c-.9-.400-1.6-1.1-2-2l.700-.8-1-1.7z" />
  </svg>
);
