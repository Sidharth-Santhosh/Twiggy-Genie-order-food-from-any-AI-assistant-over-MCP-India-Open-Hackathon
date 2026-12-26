export function TwiggyLogo({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  const fillBg = inverted ? '#FFFFFF' : '#1E6F3D';
  const fillFg = inverted ? '#1E6F3D' : '#F2F7F3';
  const ringStroke = inverted ? 'rgba(30, 111, 61, 0.18)' : 'rgba(255, 255, 255, 0.16)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Twiggy Genie Logo"
    >
      {/* Rounded botanical squircle badge */}
      <rect x="2" y="2" width="36" height="36" rx="10.5" fill={fillBg} />
      <rect
        x="3.4"
        y="3.4"
        width="33.2"
        height="33.2"
        rx="9.2"
        stroke={ringStroke}
        strokeWidth="0.9"
      />
      {/* Culinary bowl seamlessly forming a conversational speech-bubble tail */}
      <path
        d="M 9.5 15.5 C 9.5 14.8 10 14.4 10.7 14.4 H 29.3 C 30 14.4 30.5 14.8 30.5 15.5 C 30.5 19.3 29.2 21.8 27.5 23.1 L 29.8 26.8 L 25 24.8 L 24.3 25.7 Q 24 26.1 23.4 26.1 H 16.6 Q 16 26.1 15.7 25.6 C 12 24.3 9.5 20.6 9.5 15.5 Z"
        fill={fillFg}
      />
    </svg>
  );
}
