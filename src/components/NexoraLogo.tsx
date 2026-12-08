export function NexoraLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="nexoraPrismGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A855F7" />
          <stop offset="55%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#4C1D95" />
        </linearGradient>
        <linearGradient id="nexoraFacetGrad" x1="12" y1="8" x2="28" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5F3FF" />
          <stop offset="100%" stopColor="#C4B5FD" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill="url(#nexoraPrismGrad)" />
      <path
        d="M20 7.5L30.5 13.5V26.5L20 32.5L9.5 26.5V13.5L20 7.5Z"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.2"
      />
      <path
        d="M14.5 25.5V14.5L25.5 25.5V14.5"
        stroke="url(#nexoraFacetGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="14.5" cy="14.5" r="1.8" fill="#FFFFFF" />
      <circle cx="25.5" cy="25.5" r="1.8" fill="#FFFFFF" />
    </svg>
  );
}
