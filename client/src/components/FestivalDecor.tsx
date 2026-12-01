import type { FestivalTheme } from "@/lib/festival-themes";

const PARTICLE_COUNT = 20;
const BULB_COUNT = 16;
const EMOJI_EXTRA_SIZE = 10;

const PARTICLES = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
  left: (i * 47) % 100,
  size: 6 + ((i * 5) % 9),
  delay: -((i * 13) % 20),
  duration: 11 + ((i * 7) % 9),
  drift: ((i * 17) % 40) - 20,
}));

// Snow or the festival's own little pictures drifting over the whole app. It never catches a tap
// and stops for people who asked for less motion.
export function FestivalParticles({ theme }: { theme: FestivalTheme }) {
  const symbols = theme.particles;
  return (
    <div className="fest-fall" aria-hidden="true">
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className={symbols ? "is-symbol" : undefined}
          style={{ left: `${p.left}%`, width: symbols ? undefined : p.size, height: symbols ? undefined : p.size, fontSize: symbols ? p.size + EMOJI_EXTRA_SIZE : undefined, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, ["--drift" as string]: `${p.drift}px` }}
        >{symbols ? symbols[i % symbols.length] : null}</span>
      ))}
    </div>
  );
}

// A string of twinkling lights hung under the top bar.
export function FestivalLights({ theme }: { theme: FestivalTheme }) {
  const colours = Object.fromEntries(theme.bulbs.map((colour, i) => [`--b${i}`, colour]));
  return (
    <div className="fest-lights" aria-hidden="true" style={colours}>
      {Array.from({ length: BULB_COUNT }, (_, i) => <span key={i} style={{ animationDelay: `${(i % 4) * 0.35}s` }} />)}
    </div>
  );
}
