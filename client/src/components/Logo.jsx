import { useId } from 'react';

/**
 * The AutoReviewer mark: a mint tile with a code bracket and a check, i.e. "code, reviewed".
 * Decorative next to the visible name.
 */
export default function Logo({ size = 28 }) {
  const gradient = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ff0c6" />
          <stop offset="1" stopColor="#14b88a" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gradient})`} />
      <path
        d="M11 9.5 6.5 16l4.5 6.5"
        fill="none"
        stroke="#03140e"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m14.5 16.5 3.3 3.3 7-7.6"
        fill="none"
        stroke="#03140e"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
