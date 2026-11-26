// Missions: rings to thread, strips to land on, and the score.
// A mission state tracks what is done; the flight model reports the events.

import { AIRSTRIPS, MISSIONS, RING, SCORE } from './config.js';
import { EVENT_CRASH, EVENT_LANDED } from './flight.js';
import { headingVector } from './terrain.js';

export const MISSION_EVENT_NONE = 0;
export const MISSION_EVENT_RING = 1;
export const MISSION_EVENT_DELIVERY = 2;
export const MISSION_EVENT_COMPLETE = 4;
export const MISSION_EVENT_WRONG_STRIP = 8;

function stripById(id) {
  return AIRSTRIPS.find((strip) => strip.id === id);
}

/** A fresh run of the mission at `index`, with its rings and landing list. */
export function createMission(index) {
  const def = MISSIONS[index];
  const start = stripById(def.landAt);
  const rings = def.rings.map((ring, i) => {
    const from = i === 0 ? { x: start.x, y: start.elevation + 60, z: start.z } : def.rings[i - 1];
    const dx = ring.x - from.x;
    const dy = ring.y - from.y;
    const dz = ring.z - from.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return {
      ...ring,
      normal: { x: dx / len, y: dy / len, z: dz / len },
      done: false,
    };
  });
  return {
    def,
    rings,
    ringIndex: 0,
    landQueue: [def.landAt, ...(def.landThen ?? [])],
    landIndex: 0,
    score: 0,
    ringsHit: 0,
    deliveries: 0,
    landings: 0,
    elapsed: 0,
    complete: false,
    failed: false,
    failReason: '',
    lastMessage: '',
    lastBonus: 0,
    prevRingSide: null,
  };
}

/** The strip the pilot must land on next, or null when the flying is done. */
export function currentTarget(mission) {
  if (mission.ringIndex < mission.rings.length) return null;
  return stripById(mission.landQueue[mission.landIndex]) ?? null;
}

/** Short objective line for the HUD banner. */
export function objectiveText(mission) {
  if (mission.complete) return 'Mission complete — nice flying!';
  if (mission.failed) return mission.failReason;
  if (mission.ringIndex < mission.rings.length) {
    return `Ring ${mission.ringIndex + 1} of ${mission.rings.length} — thread the gold ring`;
  }
  const target = stripById(mission.landQueue[mission.landIndex]);
  return target ? `Land at ${target.name} — gear down, slow and straight` : '';
}

/** The next thing to fly to: a ring, or the runway threshold of the target strip. */
export function nextWaypoint(mission, plane) {
  if (mission.ringIndex < mission.rings.length) {
    const ring = mission.rings[mission.ringIndex];
    return { x: ring.x, y: ring.y, z: ring.z, kind: 'ring', ring };
  }
  const target = stripById(mission.landQueue[mission.landIndex]);
  if (!target) return null;
  const f = headingVector(target.heading);
  // The approach fix: just short of the threshold, on the glide slope.
  return {
    x: target.x - f.x * (target.length / 2 + 100),
    y: target.elevation + 30,
    z: target.z - f.z * (target.length / 2 + 100),
    kind: 'runway',
    strip: target,
  };
}

/**
 * Advance the mission one step from the plane's position and the flight
 * events. Returns a mission event bitmask and sets `lastMessage` for the HUD.
 */
export function stepMission(mission, plane, flightEvents) {
  let events = MISSION_EVENT_NONE;
  mission.elapsed += 1 / 60;
  mission.lastMessage = '';
  mission.lastBonus = 0;

  // Ring crossing: the signed distance to the ring's plane flips as the plane
  // passes through it; a pass counts when the crossing is inside the ring.
  if (mission.ringIndex < mission.rings.length) {
    const ring = mission.rings[mission.ringIndex];
    const side =
      (plane.x - ring.x) * ring.normal.x +
      (plane.y - ring.y) * ring.normal.y +
      (plane.z - ring.z) * ring.normal.z;
    if (mission.prevRingSide !== null && mission.prevRingSide < 0 && side >= 0) {
      const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
      if (dist <= RING.radius) {
        ring.done = true;
        mission.ringIndex += 1;
        mission.ringsHit += 1;
        const centred = dist < RING.radius * 0.45;
        const points = RING.points + (centred ? RING.centreBonus : 0);
        mission.score += points;
        mission.lastBonus = points;
        mission.lastMessage = centred
          ? `Ring ${mission.ringsHit} — dead centre! +${points}`
          : `Ring ${mission.ringsHit} — +${points}`;
        events |= MISSION_EVENT_RING;
      }
    }
    mission.prevRingSide = side;
  }

  if (flightEvents & EVENT_LANDED) {
    const strip = plane.landedStrip;
    mission.landings += 1;
    const target = stripById(mission.landQueue[mission.landIndex]);
    if (target && strip.id === target.id && mission.ringIndex >= mission.rings.length) {
      // A landing on the strip the mission asked for.
      const sink = Math.max(0, plane.lastSink);
      const quality = Math.max(0, 1 - sink / 4.5);
      const points = SCORE.landingBase + Math.round(quality * SCORE.landingPerfect);
      mission.score += points;
      mission.lastBonus = points;
      mission.landIndex += 1;
      plane.fuel = 100;
      if (mission.def.id === 'hop') {
        mission.deliveries += 1;
        mission.score += SCORE.delivery;
        mission.lastMessage = `Cargo delivered at ${strip.name}! +${points + SCORE.delivery}`;
      } else {
        mission.lastMessage = `Landed at ${strip.name} — +${points}`;
      }
      events |= MISSION_EVENT_DELIVERY;
      if (mission.landIndex >= mission.landQueue.length) {
        mission.complete = true;
        const timeBonus = Math.max(0, Math.round((mission.def.parSeconds - mission.elapsed) * SCORE.timePerSecond));
        mission.score += timeBonus;
        mission.lastBonus = timeBonus;
        mission.lastMessage = `Mission complete! Time bonus +${timeBonus}`;
        events |= MISSION_EVENT_COMPLETE;
      }
    } else if (target && strip.id === target.id) {
      mission.lastMessage = 'Wrong time to land — fly the rings first!';
      events |= MISSION_EVENT_WRONG_STRIP;
    } else {
      mission.lastMessage = `Landed at ${strip.name} — not your stop. Refuelled.`;
      plane.fuel = 100;
      events |= MISSION_EVENT_WRONG_STRIP;
    }
  }

  if (flightEvents & EVENT_CRASH) {
    mission.failed = true;
    mission.failReason = plane.crashReason;
  }
  return events;
}
