export function TwiggyLogo({
  size = 36,
  inverted = false,
}: {
  size?: number;
  inverted?: boolean;
}) {
  const width = Math.round(size * (5 / 3));
  return (
    <img
      src="/logo.png?v=4"
      alt="Twiggy Genie Logo"
      width={width}
      height={size}
      style={{ width, height: size }}
      className={`shrink-0 rounded-xl object-contain select-none ${
        inverted ? 'ring-1 ring-white/35 shadow-sm' : ''
      }`}
    />
  );
}
