// The island archipelago: a heightmap over the sea, three flattened airstrips,
// and the ground colour for a point. Pure functions of (x, z) — no DOM here.

import { AIRSTRIPS, PALETTE } from './config.js';
import { createRandom, valueNoise } from './random.js';

/** Gaussian island bumps: centre, radius and peak height in metres. */
const ISLANDS = [
  { x: 0, z: -300, radius: 850, height: 95 },
  { x: 950, z: -1150, radius: 700, height: 120 },
  { x: -1050, z: -1350, radius: 750, height: 170 },
  { x: 250, z: -1950, radius: 650, height: 80 },
  { x: -650, z: -700, radius: 520, height: 60 },
  { x: 1400, z: -300, radius: 420, height: 55 },
  { x: -1500, z: 250, radius: 480, height: 70 },
];

const NOISE_SEED = 20261126;

/** Raw island height before the airstrips are flattened into it. */
function islandHeight(x, z) {
  let h = -14;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d2 = (dx * dx + dz * dz) / (island.radius * island.radius);
    if (d2 < 4) h += island.height * Math.exp(-d2 * 1.6);
  }
  // Rolling hills on the land, gentle swell under the sea.
  const hills = valueNoise(x, z, 260, NOISE_SEED) * 14 + valueNoise(x, z, 90, NOISE_SEED + 7) * 5;
  return h + hills * Math.max(0, Math.min(1, (h + 14) / 30));
}

/** Heading in degrees to a unit forward vector (north is -z). */
export function headingVector(degrees) {
  const r = (degrees * Math.PI) / 180;
  return { x: Math.sin(r), z: -Math.cos(r) };
}

/**
 * How far (x, z) is along and across a strip's centreline, in metres.
 * `along` runs from -length/2 (threshold) to +length/2 (far end).
 */
export function stripCoords(strip, x, z) {
  const f = headingVector(strip.heading);
  const r = { x: -f.z, z: f.x };
  const dx = x - strip.x;
  const dz = z - strip.z;
  return { along: dx * f.x + dz * f.z, across: dx * r.x + dz * r.z };
}

/** The ground height at (x, z), with the airstrips flattened into the land. */
export function groundHeight(x, z) {
  let h = islandHeight(x, z);
  for (const strip of AIRSTRIPS) {
    const c = stripCoords(strip, x, z);
    const halfL = strip.length / 2;
    const halfW = strip.width / 2;
    if (Math.abs(c.along) < halfL + 90 && Math.abs(c.across) < halfW + 90) {
      const edgeX = Math.max(0, (Math.abs(c.along) - halfL) / 90);
      const edgeZ = Math.max(0, (Math.abs(c.across) - halfW) / 90);
      const edge = Math.max(edgeX, edgeZ);
      const t = Math.min(1, edge);
      const blend = t * t * (3 - 2 * t);
      h = strip.elevation * (1 - blend) + h * blend;
    }
  }
  return h;
}

/** True when (x, z) is on a strip's paved surface. */
export function onStrip(strip, x, z) {
  const c = stripCoords(strip, x, z);
  return Math.abs(c.along) <= strip.length / 2 && Math.abs(c.across) <= strip.width / 2;
}

/** The strip under (x, z), or null when the point is off every runway. */
export function stripAt(x, z) {
  for (const strip of AIRSTRIPS) {
    if (onStrip(strip, x, z)) return strip;
  }
  return null;
}

/** Ground colour for a point, by height and vegetation noise. */
export function groundColour(x, z) {
  const h = groundHeight(x, z);
  if (h < 0.5) return PALETTE.waterDeep;
  if (h < 3.5) return h < 1.8 ? PALETTE.waterShallow : PALETTE.sand;
  const veg = valueNoise(x, z, 130, NOISE_SEED + 21);
  if (h > 150) return PALETTE.snow;
  if (h > 95) return PALETTE.rock;
  if (veg > 0.25) return PALETTE.forest;
  return veg > -0.35 ? PALETTE.grass : PALETTE.grassDry;
}

/** A strip's paved colour: asphalt, or its white centreline near the middle. */
export function stripColour(strip, x, z) {
  const c = stripCoords(strip, x, z);
  const dash = Math.floor((c.along + strip.length / 2) / 24) % 2 === 0;
  if (Math.abs(c.across) < 1.2 && dash) return PALETTE.runwayLine;
  if (Math.abs(c.across) > strip.width / 2 - 2) return PALETTE.runwayLine;
  return PALETTE.runway;
}

/** Puffy clouds drifting over the islands, fixed for a seed. */
export function makeClouds(seed) {
  const random = createRandom(seed);
  const clouds = [];
  for (let i = 0; i < 30; i += 1) {
    clouds.push({
      x: random.range(-2200, 2200),
      y: random.range(320, 620),
      z: random.range(-2600, 600),
      scale: random.range(40, 110),
      puffs: Math.floor(random.range(3, 6)),
    });
  }
  return clouds;
}
