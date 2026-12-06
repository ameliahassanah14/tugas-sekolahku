import React from 'react';

interface AppLogoProps {
  className?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({ className = 'h-5 w-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Stacked / Shelf Books Icon */}
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H10v18H6.5a2.5 2.5 0 0 0 0 5" opacity="0" />
    <rect x="3" y="4" width="5" height="16" rx="1" />
    <path d="M5.5 8v4" />
    <rect x="8" y="3" width="5" height="17" rx="1" />
    <path d="M10.5 7v5" />
    <path d="M15.2 4.3 19.8 5.5a1 1 0 0 1 .7 1.2l-3.6 13.5a1 1 0 0 1-1.2.7l-4.6-1.2a1 1 0 0 1-.7-1.2L14 5a1 1 0 0 1 1.2-.7Z" />
  </svg>
);
