const FLAKE_COUNT = 22;
const BULB_COUNT = 16;

const FLAKES = Array.from({ length: FLAKE_COUNT }, (_, i) => ({
  left: (i * 47) % 100,
  size: 6 + ((i * 5) % 9),
  delay: -((i * 13) % 20),
  duration: 11 + ((i * 7) % 9),
  drift: ((i * 17) % 40) - 20,
}));

// Snow drifting over the whole app. It never catches a tap and stops for people who asked for less motion.
export function ChristmasSnow() {
  return (
    <div className="xmas-snow" aria-hidden="true">
      {FLAKES.map((flake, i) => (
        <span key={i} style={{ left: `${flake.left}%`, width: flake.size, height: flake.size, animationDelay: `${flake.delay}s`, animationDuration: `${flake.duration}s`, ["--drift" as string]: `${flake.drift}px` }} />
      ))}
    </div>
  );
}

// A string of twinkling lights hung under the top bar.
export function ChristmasLights() {
  return (
    <div className="xmas-lights" aria-hidden="true">
      {Array.from({ length: BULB_COUNT }, (_, i) => <span key={i} style={{ animationDelay: `${(i % 4) * 0.35}s` }} />)}
    </div>
  );
}
