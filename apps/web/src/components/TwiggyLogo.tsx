export function TwiggyLogo({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  return (
    <img
      src="/logo.png"
      alt="Twiggy Genie Logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-[22%] object-cover select-none ${
        inverted ? 'ring-1 ring-white/35 shadow-sm' : ''
      }`}
    />
  );
}
