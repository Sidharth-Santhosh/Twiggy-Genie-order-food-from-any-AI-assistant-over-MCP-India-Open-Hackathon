export function TwiggyLogo({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Twiggy Genie Logo"
    >
      {/* Conversational speech-plate emblem */}
      <path
        d="M20 4C11.163 4 4 10.94 4 19.5C4 23.13 5.294 26.47 7.46 29.11L5.8 35.2L12.14 33.42C14.51 34.44 17.18 35 20 35C28.837 35 36 28.06 36 19.5C36 10.94 28.837 4 20 4Z"
        fill={inverted ? '#FFFFFF' : '#FF5200'}
        stroke={inverted ? '#FFFFFF' : '#FF5200'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle
        cx="20"
        cy="19.5"
        r="9.2"
        stroke={inverted ? '#FF5200' : '#FFFFFF'}
        strokeOpacity="0.35"
        strokeWidth="1.5"
        strokeDasharray="3 2.5"
      />
      <path
        d="M20 11.5L22.1 17.4L28 19.5L22.1 21.6L20 27.5L17.9 21.6L12 19.5L17.9 17.4L20 11.5Z"
        fill={inverted ? '#FF5200' : '#FFFFFF'}
      />
    </svg>
  );
}
