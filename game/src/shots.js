// The screenshot scenes behind ?shot=start|play|land|end. Each one plays the
// real rules forward from a fresh mission for a fixed number of steps, steered
// by a simple autopilot (bank toward the waypoint, pitch toward its altitude,
// throttle back on final), so the frame is what a short game really looks like
// and the same seed always gives the same frame.

import { STEP } from './config.js';
import { MISSION_EVENT_COMPLETE, nextWaypoint } from './missions.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { headingVector } from './terrain.js';

const START_SECONDS = 2;
const PLAY_SECONDS = 29;
const LAND_SECONDS = 26;
const END_LIMIT_SECONDS = 200;

function headingError(target, current) {
  return ((((target - current) % 360) + 540) % 360) - 180;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * The autopilot's stick. Rings are flown along their approach axis: it aims
 * at a lead point on the axis ahead of the ring, so the nose is lined up
 * straight through it long before arrival, and a missed ring gets a go-around
 * back along the same axis instead of an orbit. Runways are flown down the
 * glide slope to the threshold, then straight down the strip.
 */
export function autopilotControl(plane, mission) {
  const waypoint = nextWaypoint(mission, plane);
  if (!waypoint) return { pitch: 0, roll: 0, throttle: 0, gear: plane.gearDown, flaps: plane.flaps };

  let targetX = waypoint.x;
  let targetY = waypoint.y;
  let targetZ = waypoint.z;
  let throttle = 0.78;
  let gear = plane.gearDown;
  let flaps = plane.flaps;
  let desiredAltitude = waypoint.y;
  /** A fixed pitch the autopilot holds on short final, instead of chasing altitude. */
  let pitchOverride = null;

  if (waypoint.kind === 'ring') {
    const ring = waypoint.ring;
    const side =
      (plane.x - ring.x) * ring.normal.x +
      (plane.y - ring.y) * ring.normal.y +
      (plane.z - ring.z) * ring.normal.z;
    const distToRing = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
    if (side > 0) {
      targetX = ring.x - ring.normal.x * 220;
      targetY = ring.y;
      targetZ = ring.z - ring.normal.z * 220;
    } else if (distToRing > 120) {
      const lead = clamp(distToRing * 0.4, 80, 250);
      targetX = ring.x - ring.normal.x * lead;
      targetY = ring.y;
      targetZ = ring.z - ring.normal.z * lead;
    }
    desiredAltitude = targetY;
    // Slow down for the ring: a tighter turn and a cleaner thread.
    if (distToRing < 350) throttle = 0.55;
  } else {
    const strip = waypoint.strip;
    const f = headingVector(strip.heading);
    const thresholdX = strip.x - f.x * (strip.length / 2);
    const thresholdZ = strip.z - f.z * (strip.length / 2);
    // Along-track distance to the threshold: negative on approach, positive
    // once past it. The glide slope and the throttle both key off this, so
    // neither flips back up after the plane crosses the threshold.
    const along = (plane.x - thresholdX) * f.x + (plane.z - thresholdZ) * f.z;
    gear = true;
    flaps = true;
    // A 3-degree glide slope onto the threshold, flattening in the last
    // metres so the wheels settle instead of floating.
    desiredAltitude = along > 0
      ? strip.elevation + 1.5
      : strip.elevation + Math.max(1.5, -along * 0.03);
    if (along > -150) throttle = 0.25;
    else if (along > -500) throttle = 0.32;
    else throttle = 0.5;
    // On short final, hold a steady -3 degree descent: chasing the altitude
    // number alone pitches too gently to settle the wheels.
    if (along > -150) pitchOverride = -3;
    // Past the fix, stop chasing the point and fly down the strip.
    if (along > -100) {
      targetX = strip.x + f.x * 400;
      targetY = strip.elevation + 2;
      targetZ = strip.z + f.z * 400;
    }
    if (plane.onGround) throttle = 0;
  }

  const dx = targetX - plane.x;
  const dz = targetZ - plane.z;
  const desiredHeading = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const err = headingError(desiredHeading, plane.heading);
  // A damped bank: the target bank grows with the heading error, so the turn
  // eases off as the nose comes around instead of overshooting and orbiting.
  const desiredBank = clamp(err * 1.6, -55, 55);
  const roll = clamp((desiredBank - plane.bank) / 22, -1, 1);
  // A wide turn at speed is a wide circle: when the nose is far off the
  // target, slow down so the turn tightens and the plane spirals in.
  if (waypoint.kind === 'ring') {
    if (Math.abs(err) > 100) throttle = Math.min(throttle, 0.3);
    else if (Math.abs(err) > 55) throttle = Math.min(throttle, 0.38);
  }
  const desiredPitch = pitchOverride ?? clamp(((desiredAltitude - plane.y) / 60) * 12, -13, 13);
  const pitch = clamp((desiredPitch - plane.pitch) / 7, -1, 1);
  return { pitch, roll, throttle, gear, flaps };
}

/**
 * Set `session` to the named scene (start, play, land or end; any other name
 * is start) and return the screen to draw over it and the best score to show.
 * The session is the main loop's { mission, plane, reset, step, placeOnFinal }.
 */
export function stageShot(name, session) {
  session.reset(0);
  if (name !== 'play' && name !== 'land' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      session.step(STEP, { pitch: 0, roll: 0, throttle: 0, gear: true, flaps: false });
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'land') {
    session.placeOnFinal();
    for (let index = 0; index < LAND_SECONDS / STEP; index += 1) {
      session.step(STEP, autopilotControl(session.plane, session.mission));
      if (session.plane.onGround) break;
    }
    return { screen: SCREEN_PLAY, best: 1250 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  let missionEvents = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    missionEvents = session.step(STEP, autopilotControl(session.plane, session.mission));
    if (missionEvents & MISSION_EVENT_COMPLETE) break;
    if (session.plane.crashed) break;
  }
  if (name === 'end') {
    // The debrief shows a completed mission: if the autopilot did not finish
    // the rings in the time given, bring it home from short final instead.
    // placeOnFinal marks the rings flown and the landing completes the run.
    if (!session.mission.complete && !session.plane.crashed) {
      session.placeOnFinal();
      for (let index = 0; index < 120 / STEP; index += 1) {
        missionEvents = session.step(STEP, autopilotControl(session.plane, session.mission));
        if (missionEvents & MISSION_EVENT_COMPLETE) break;
        if (session.plane.crashed) break;
      }
    }
    return { screen: SCREEN_OVER, best: session.mission.score };
  }
  return { screen: SCREEN_PLAY, best: 1250 };
}
