export function TwiggyLogo({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  const fillBg = inverted ? '#FFFFFF' : '#1E6F3D';
  const fillFg = inverted ? '#1E6F3D' : '#FFFFFF';
  const sparkAccent = inverted ? '#2F9353' : '#B7E89E';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Twiggy Genie Logo"
    >
      {/* Rounded botanical shield badge */}
      <rect x="2" y="2" width="36" height="36" rx="12" fill={fillBg} />
      {/* Minimal culinary bowl silhouette */}
      <path
        d="M9.5 21.5C9.5 27.2 14.2 31 20 31C25.8 31 30.5 27.2 30.5 21.5H9.5Z"
        fill={fillFg}
      />
      <rect x="14.5" y="31.5" width="11" height="2.2" rx="1.1" fill={fillFg} />
      {/* Conversational aroma spark lines above the bowl */}
      <path
        d="M15 17C14.3 15.2 16 13.6 15.2 11.8"
        stroke={sparkAccent}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M20 16.5C19.3 14.4 21 12.6 20.2 10.5"
        stroke={fillFg}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M25 17C24.3 15.2 26 13.6 25.2 11.8"
        stroke={sparkAccent}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
