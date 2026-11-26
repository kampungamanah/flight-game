// The bush plane: arcade flight physics in fixed steps, plus the ground.
// Pure maths over a plain state object — no DOM here, so it can run in Node.

import { PLANE } from './config.js';
import { groundHeight, headingVector, stripAt } from './terrain.js';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASH = 4;
export const EVENT_HARD = 8;
export const EVENT_FUEL_EMPTY = 16;
export const EVENT_TOUCHDOWN = 32;

const DEG = Math.PI / 180;

/** A fresh plane parked at the threshold of `strip`, facing down the runway. */
export function createPlane(strip, fuel) {
  const f = headingVector(strip.heading);
  return {
    x: strip.x - f.x * (strip.length / 2 - 30),
    y: strip.elevation + 1.2,
    z: strip.z - f.z * (strip.length / 2 - 30),
    heading: strip.heading,
    pitch: 0,
    bank: 0,
    speed: 0,
    throttle: 0,
    fuel,
    hull: 100,
    gearDown: true,
    flaps: false,
    onGround: true,
    /** True once the plane has actually climbed clear of the ground. A landing
     * only counts after this is set, so the takeoff roll's millimetre-high
     * bounces are not landings. */
    airborne: false,
    vspeed: 0,
    stalled: false,
    crashed: false,
    crashReason: '',
    landedStrip: null,
    /** Sink rate at the last touchdown, m/s — the landing score reads it. */
    lastSink: 0,
    time: 0,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * One fixed step. `control` is { pitch: -1..1 (up is +1), roll: -1..1,
 * throttle: 0..1, gear: boolean, flaps: boolean } and `wind` is the lateral
 * gust in m/s this step. Returns an event bitmask.
 */
export function stepPlane(plane, dt, control, wind) {
  if (plane.crashed) return EVENT_NONE;
  let events = EVENT_NONE;
  plane.time += dt;

  const hadFuel = plane.fuel > 0;
  plane.throttle = clamp(control.throttle, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.gearDown = control.gear;
  plane.flaps = control.flaps;

  // Throttle chases the speed it can hold; flaps trade speed for low-speed lift.
  const topSpeed = PLANE.maxSpeed * (plane.flaps ? 0.82 : 1);
  const targetSpeed = PLANE.minSpeed + plane.throttle * (topSpeed - PLANE.minSpeed);
  plane.speed += (targetSpeed - plane.speed) * PLANE.speedResponse * dt;

  // Pitch: the stick moves it, a stall drags the nose down — but only once
  // the plane is truly flying, never during the takeoff roll.
  const stallSpeed = PLANE.stallSpeed * (plane.flaps ? 0.85 : 1);
  plane.stalled = plane.speed < stallSpeed && !plane.onGround;
  if (plane.stalled && plane.airborne) {
    plane.pitch = Math.max(PLANE.maxPitchDown, plane.pitch - 14 * dt);
  } else {
    plane.pitch = clamp(
      plane.pitch + control.pitch * PLANE.pitchRate * dt,
      PLANE.maxPitchDown,
      PLANE.maxPitchUp,
    );
  }

  // Bank: the stick rolls it, and it levels itself when the stick is centred.
  plane.bank = clamp(plane.bank + control.roll * PLANE.rollRate * dt, -PLANE.maxBank, PLANE.maxBank);
  if (control.roll === 0) {
    const level = 30 * dt;
    plane.bank = Math.abs(plane.bank) <= level ? 0 : plane.bank - Math.sign(plane.bank) * level;
  }

  // A banked wing turns the plane: turn rate = g * tan(bank) / speed.
  if (plane.speed > 5 && !plane.onGround) {
    const turn = (PLANE.gravity * Math.tan(plane.bank * DEG)) / plane.speed;
    plane.heading = (plane.heading + (turn * dt) / DEG + 360) % 360;
  }

  // Lift grows with speed; below the stall it fades and the plane sinks.
  const lift = clamp(plane.speed / stallSpeed, 0, 1);
  plane.vspeed = Math.sin(plane.pitch * DEG) * plane.speed * lift;
  if (plane.stalled) plane.vspeed -= (1 - lift) * 9 * dt * 10;

  const f = headingVector(plane.heading);
  plane.x += f.x * plane.speed * dt;
  plane.z += f.z * plane.speed * dt;
  plane.y += plane.vspeed * dt;
  // Wind pushes the plane sideways, across its heading.
  plane.x += -f.z * wind * dt;
  plane.z += f.x * wind * dt;

  // Fuel burns with the throttle; an empty tank silences the engine.
  plane.fuel = Math.max(0, plane.fuel - plane.throttle * dt * (100 / PLANE.fuelSeconds));
  if (hadFuel && plane.fuel <= 0) events |= EVENT_FUEL_EMPTY;

  // The ground: landing, hard landing, or a crash.
  const ground = groundHeight(plane.x, plane.z);
  if (plane.y <= ground + 1.2) {
    plane.y = ground + 1.2;
    const strip = stripAt(plane.x, plane.z);
    const sink = -plane.vspeed;
    const aligned = strip === null
      ? 999
      : Math.min(
        Math.abs(((plane.heading - strip.heading) % 360 + 540) % 360 - 180),
        Math.abs(((plane.heading - strip.heading - 180) % 360 + 540) % 360 - 180),
      );
    if (strip && plane.gearDown && sink <= PLANE.maxLandingSink && plane.speed <= PLANE.maxLandingSpeed && aligned <= 30) {
      if (!plane.onGround && plane.airborne) {
        events |= EVENT_LANDED | EVENT_TOUCHDOWN;
        plane.landedStrip = strip;
        plane.lastSink = sink;
      }
      plane.airborne = false;
      plane.onGround = true;
      plane.vspeed = 0;
      plane.pitch = 0;
      plane.bank = 0;
      // Rolling out: brakes and drag bleed the speed off.
      plane.speed = Math.max(0, plane.speed - 22 * dt);
    } else if (strip && plane.gearDown && sink <= 9 && plane.speed <= 55 && aligned <= 45) {
      plane.hull -= PLANE.hardLandingDamage;
      plane.vspeed = 2.5;
      plane.y = ground + 1.2;
      events |= EVENT_HARD | EVENT_TOUCHDOWN;
      if (plane.hull <= 0) {
        plane.crashed = true;
        plane.crashReason = 'The airframe gave out after a hard landing.';
        events |= EVENT_CRASH;
      }
    } else if (plane.speed < 12 && sink < 2 && ground > 1) {
      // A gentle crawl onto flat grass: a rough field landing, not a crash.
      plane.hull -= 40;
      plane.onGround = true;
      plane.vspeed = 0;
      plane.speed = 0;
      events |= EVENT_HARD | EVENT_TOUCHDOWN;
      if (plane.hull <= 0) {
        plane.crashed = true;
        plane.crashReason = 'The rough field landing broke the plane apart.';
        events |= EVENT_CRASH;
      }
    } else {
      plane.crashed = true;
      plane.onGround = true;
      plane.speed = 0;
      if (!plane.gearDown && strip) {
        plane.crashReason = 'Belly landing — the gear was up.';
      } else if (ground < 0.5) {
        plane.crashReason = 'Ditched in the sea.';
      } else if (sink > PLANE.maxLandingSink) {
        plane.crashReason = 'Slammed into the ground.';
      } else {
        plane.crashReason = 'Crashed into the terrain.';
      }
      events |= EVENT_CRASH;
    }
  } else {
    plane.onGround = false;
    plane.landedStrip = null;
    if (plane.y > ground + 5) plane.airborne = true;
  }
  return events;
}

/** Knots and feet, the units the HUD speaks. */
export function knots(speedMs) {
  return speedMs * 1.94384;
}

export function feet(metres) {
  return metres * 3.28084;
}
