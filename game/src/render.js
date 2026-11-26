// The painter: sky, sea horizon, projected island terrain, rings, the chase
// camera's plane, and the lit HUD. All drawing is Canvas 2D — no images, no
// network — so every pixel is the game's own code.

import { AIRSTRIPS, FONT, FONT_MONO, PALETTE, VIEW, WORLD } from './config.js';
import { feet, knots } from './flight.js';
import { currentTarget, nextWaypoint, objectiveText } from './missions.js';
import { groundColour, groundHeight, headingVector, makeClouds, stripColour, stripAt } from './terrain.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DEG = Math.PI / 180;
const FOV = 68;

/** Darken a #rrggbb colour by `factor` (1 keeps it). */
function shade(hex, factor) {
  const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
  return `rgb(${r},${g},${b})`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** A pinhole camera: basis vectors plus the focal length for VIEW. */
function makeCamera(plane, width, height) {
  const heading = plane.heading * DEG;
  const pitch = plane.pitch * DEG;
  const bank = plane.bank * DEG * 0.45;
  const fwd = {
    x: Math.sin(heading) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(heading) * Math.cos(pitch),
  };
  const right = { x: Math.cos(heading), y: 0, z: Math.sin(heading) };
  const bankedRight = {
    x: right.x * Math.cos(bank),
    y: Math.sin(bank),
    z: right.z * Math.cos(bank),
  };
  const pos = {
    x: plane.x - fwd.x * 17 + bankedRight.x * 0 - 0,
    y: plane.y - fwd.y * 17 + 5.2,
    z: plane.z - fwd.z * 17,
  };
  const look = {
    x: plane.x + fwd.x * 42,
    y: plane.y + fwd.y * 42 - 1.5,
    z: plane.z + fwd.z * 42,
  };
  const f = {
    x: look.x - pos.x,
    y: look.y - pos.y,
    z: look.z - pos.z,
  };
  const fl = Math.hypot(f.x, f.y, f.z);
  f.x /= fl;
  f.y /= fl;
  f.z /= fl;
  // right = normalize(cross(f, worldUp))
  let r = { x: -f.z, y: 0, z: f.x };
  const rl = Math.hypot(r.x, r.z) || 1;
  r.x /= rl;
  r.z /= rl;
  // Roll the camera with the bank, gently.
  const cosB = Math.cos(bank);
  const sinB = Math.sin(bank);
  const rRolled = { x: r.x * cosB, y: sinB, z: r.z * cosB };
  const u = {
    x: rRolled.y * f.z - rRolled.z * f.y,
    y: rRolled.z * f.x - rRolled.x * f.z,
    z: rRolled.x * f.y - rRolled.y * f.x,
  };
  return {
    pos,
    f,
    r: rRolled,
    u,
    cx: width / 2,
    cy: height / 2,
    focal: (height / 2) / Math.tan((FOV / 2) * DEG),
  };
}

/** Project a world point to screen space, or null when behind the camera. */
function project(camera, p) {
  const dx = p.x - camera.pos.x;
  const dy = p.y - camera.pos.y;
  const dz = p.z - camera.pos.z;
  const z = dx * camera.f.x + dy * camera.f.y + dz * camera.f.z;
  if (z < 0.5) return null;
  // A point just in front of the lens is clamped to the near plane instead of
  // being dropped: the ground rushing under the camera stretches to the
  // screen's edge, as it should, instead of leaving a hole in the terrain.
  const zc = Math.max(z, 2);
  const x = dx * camera.r.x + dy * camera.r.y + dz * camera.r.z;
  const y = dx * camera.u.x + dy * camera.u.y + dz * camera.u.z;
  return {
    x: camera.cx + (x / zc) * camera.focal,
    y: camera.cy - (y / zc) * camera.focal,
    depth: z,
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const clouds = makeClouds(77);

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }

  function drawSky(camera, dusk) {
    const w = VIEW.width;
    const h = VIEW.height;
    const top = dusk ? PALETTE.duskTop : PALETTE.skyTop;
    const mid = dusk ? PALETTE.duskMid : PALETTE.skyMid;
    const horizon = dusk ? PALETTE.duskHorizon : PALETTE.skyHorizon;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, top);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(0.75, horizon);
    grad.addColorStop(1, horizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // The sea: a flat band below the horizon line the camera sees.
    const far = {
      x: camera.pos.x + camera.f.x * 4000,
      y: 0,
      z: camera.pos.z + camera.f.z * 4000,
    };
    const horizonPoint = project(camera, far);
    const horizonY = horizonPoint ? horizonPoint.y : h * 0.55;
    const sea = ctx.createLinearGradient(0, horizonY, 0, h);
    sea.addColorStop(0, dusk ? '#7a4a52' : PALETTE.waterShallow);
    sea.addColorStop(1, dusk ? '#2c2338' : PALETTE.waterDeep);
    ctx.fillStyle = sea;
    ctx.fillRect(0, Math.max(0, horizonY), w, h);

    // The sun, low and warm, in a fixed part of the sky.
    const sunDir = dusk
      ? { x: -0.55, y: 0.10, z: -0.83 }
      : { x: 0.45, y: 0.42, z: -0.78 };
    const sunPoint = project(camera, {
      x: camera.pos.x + sunDir.x * 3000,
      y: camera.pos.y + sunDir.y * 3000,
      z: camera.pos.z + sunDir.z * 3000,
    });
    if (sunPoint) {
      const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, 130);
      glow.addColorStop(0, dusk ? 'rgba(255, 190, 110, 0.95)' : 'rgba(255, 243, 196, 0.95)');
      glow.addColorStop(0.25, dusk ? 'rgba(255, 150, 90, 0.45)' : 'rgba(255, 240, 180, 0.4)');
      glow.addColorStop(1, 'rgba(255, 240, 180, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunPoint.x - 140, sunPoint.y - 140, 280, 280);
      ctx.fillStyle = PALETTE.sun;
      ctx.beginPath();
      ctx.arc(sunPoint.x, sunPoint.y, dusk ? 26 : 20, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawClouds(camera, time, dusk) {
    ctx.save();
    for (const cloud of clouds) {
      const drift = ((time * 2 + cloud.x) % 4400 + 4400) % 4400 - 2200;
      const p = project(camera, { x: drift, y: cloud.y, z: cloud.z });
      if (!p || p.x < -260 || p.x > VIEW.width + 260 || p.y < -120 || p.y > VIEW.height + 120) continue;
      const scale = (cloud.scale * camera.focal) / p.depth;
      if (scale < 4) continue;
      ctx.fillStyle = dusk ? 'rgba(255, 190, 160, 0.6)' : 'rgba(255, 255, 255, 0.7)';
      for (let i = 0; i < cloud.puffs; i += 1) {
        const ox = (i - cloud.puffs / 2) * scale * 0.55;
        const oy = Math.sin(i * 2.3) * scale * 0.16;
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + oy, scale * 0.55, scale * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawTerrain(camera, dusk) {
    const step = WORLD.cell;
    const range = 1350;
    const quads = [];
    const startX = Math.floor((camera.pos.x - range) / step) * step;
    const startZ = Math.floor((camera.pos.z - range) / step) * step;
    for (let gx = startX; gx < camera.pos.x + range; gx += step) {
      for (let gz = startZ; gz < camera.pos.z + range; gz += step) {
        const cx = gx + step / 2;
        const cz = gz + step / 2;
        const dx = cx - camera.pos.x;
        const dz = cz - camera.pos.z;
        const forward = dx * camera.f.x + dz * camera.f.z;
        if (forward < -40 || forward > WORLD.viewDistance) continue;
        const lateral = Math.abs(dx * camera.r.x + dz * camera.r.z);
        if (lateral > 1500) continue;
        const corners = [
          { x: gx, y: groundHeight(gx, gz), z: gz },
          { x: gx + step, y: groundHeight(gx + step, gz), z: gz },
          { x: gx + step, y: groundHeight(gx + step, gz + step), z: gz + step },
          { x: gx, y: groundHeight(gx, gz + step), z: gz + step },
        ];
        const projected = corners.map((c) => project(camera, c));
        if (projected.some((p) => p === null)) continue;
        const strip = stripAt(cx, cz);
        const colour = strip ? stripColour(strip, cx, cz) : groundColour(cx, cz);
        const depth = forward;
        quads.push({ points: projected, colour, depth });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const quad of quads) {
      const shadeFactor = dusk
        ? 1 - 0.28 * Math.min(1, quad.depth / WORLD.viewDistance)
        : 1 - 0.22 * Math.min(1, quad.depth / WORLD.viewDistance);
      ctx.fillStyle = shade(quad.colour, shadeFactor);
      ctx.beginPath();
      ctx.moveTo(quad.points[0].x, quad.points[0].y);
      for (let i = 1; i < 4; i += 1) ctx.lineTo(quad.points[i].x, quad.points[i].y);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** A gold target ring, drawn as a projected circle with a light beam. */
  function drawRing(camera, ring, isNext, time, dusk) {
    const centre = { x: ring.x, y: ring.y, z: ring.z };
    const n = ring.normal;
    let u = { x: n.z, y: 0, z: -n.x };
    const ul = Math.hypot(u.x, u.z) || 1;
    u = { x: u.x / ul, y: 0, z: u.z / ul };
    const v = {
      x: n.y * u.z - n.z * u.y,
      y: n.z * u.x - n.x * u.z,
      z: n.x * u.y - n.y * u.x,
    };
    const points = [];
    for (let i = 0; i <= 28; i += 1) {
      const t = (i / 28) * Math.PI * 2;
      points.push(project(camera, {
        x: centre.x + (u.x * Math.cos(t) + v.x * Math.sin(t)) * RING_RADIUS,
        y: centre.y + (u.y * Math.cos(t) + v.y * Math.sin(t)) * RING_RADIUS,
        z: centre.z + (u.z * Math.cos(t) + v.z * Math.sin(t)) * RING_RADIUS,
      }));
    }
    if (points.some((p) => p === null)) return;
    const depth = Math.hypot(centre.x - camera.pos.x, centre.y - camera.pos.y, centre.z - camera.pos.z);
    const width = Math.max(2, (900 / depth) * 3);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ring.done ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ring;
    ctx.globalAlpha = ring.done ? 0.45 : 0.95;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.stroke();
    if (isNext) {
      // A beacon beam above the next ring, so it can be found from afar.
      const base = project(camera, centre);
      const top = project(camera, { x: centre.x, y: centre.y + 260, z: centre.z });
      if (base && top) {
        ctx.globalAlpha = 0.16 + 0.06 * Math.sin(time * 4);
        ctx.strokeStyle = PALETTE.ringNext;
        ctx.lineWidth = Math.max(3, width * 2.2);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** The plane's shadow where it falls on the ground or the sea. */
  function drawPlaneShadow(camera, plane) {
    const ground = groundHeight(plane.x, plane.z);
    const p = project(camera, { x: plane.x, y: ground + 1, z: plane.z });
    if (!p) return;
    const size = Math.max(6, (1400 / Math.max(60, plane.y - ground)) * 2.2);
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#06202f';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, size * 1.6, size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** The bush plane from the chase camera: rear fuselage, wings, tail, nav lights. */
  function drawPlane(plane, time, scaleFactor = 1, cyFactor = 0.60) {
    const w = VIEW.width;
    const h = VIEW.height;
    const cx = w / 2;
    const cy = h * cyFactor;
    const scale = (w / 1280) * scaleFactor;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.bank * DEG * 0.85);
    ctx.scale(scale, scale);
    ctx.translate(0, plane.pitch * 1.1);

    // Wings: a broad, slightly dihedral pair with orange tips.
    ctx.fillStyle = PALETTE.planeCream;
    ctx.beginPath();
    ctx.moveTo(-14, 6);
    ctx.lineTo(-190, -26);
    ctx.lineTo(-196, -10);
    ctx.lineTo(-14, 26);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(14, 6);
    ctx.lineTo(190, -26);
    ctx.lineTo(196, -10);
    ctx.lineTo(14, 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeOrange;
    ctx.beginPath();
    ctx.moveTo(-190, -26);
    ctx.lineTo(-168, -22);
    ctx.lineTo(-174, -8);
    ctx.lineTo(-196, -10);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(190, -26);
    ctx.lineTo(168, -22);
    ctx.lineTo(174, -8);
    ctx.lineTo(196, -10);
    ctx.closePath();
    ctx.fill();

    // Tailplane and fin.
    ctx.fillStyle = PALETTE.planeCream;
    ctx.beginPath();
    ctx.moveTo(-58, -34);
    ctx.lineTo(-96, -52);
    ctx.lineTo(-92, -40);
    ctx.lineTo(-52, -22);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(58, -34);
    ctx.lineTo(96, -52);
    ctx.lineTo(92, -40);
    ctx.lineTo(52, -22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeOrange;
    ctx.beginPath();
    ctx.moveTo(-8, -78);
    ctx.lineTo(10, -78);
    ctx.lineTo(16, -18);
    ctx.lineTo(-14, -18);
    ctx.closePath();
    ctx.fill();

    // Fuselage, seen from behind: cream body, orange cheatline, dark windows.
    ctx.fillStyle = PALETTE.planeCream;
    ctx.beginPath();
    ctx.moveTo(-34, -16);
    ctx.quadraticCurveTo(-40, 34, -26, 62);
    ctx.lineTo(26, 62);
    ctx.quadraticCurveTo(40, 34, 34, -16);
    ctx.quadraticCurveTo(30, -30, 0, -30);
    ctx.quadraticCurveTo(-30, -30, -34, -16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.planeOrange;
    ctx.fillRect(-36, 6, 72, 10);
    ctx.fillStyle = PALETTE.planeDark;
    ctx.beginPath();
    ctx.ellipse(0, -8, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9db8cc';
    ctx.beginPath();
    ctx.ellipse(-9, -8, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(9, -8, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Registration, small on the tail cone.
    ctx.fillStyle = PALETTE.planeDark;
    ctx.font = 'bold 11px ' + FONT_MONO;
    ctx.textAlign = 'center';
    ctx.fillText('N77SK', 0, 44);

    // Landing gear, when it is down.
    if (plane.gearDown) {
      ctx.strokeStyle = PALETTE.planeDark;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-20, 52);
      ctx.lineTo(-28, 78);
      ctx.moveTo(20, 52);
      ctx.lineTo(28, 78);
      ctx.stroke();
      ctx.fillStyle = '#14181d';
      ctx.beginPath();
      ctx.arc(-28, 82, 8, 0, Math.PI * 2);
      ctx.arc(28, 82, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nav lights: red port, green starboard, white strobe blinking.
    ctx.fillStyle = '#ff4d4d';
    ctx.beginPath();
    ctx.arc(-194, -18, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4dff88';
    ctx.beginPath();
    ctx.arc(194, -18, 5, 0, Math.PI * 2);
    ctx.fill();
    if (Math.sin(time * 6) > 0.4) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -76, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(157, 184, 204, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function hudText(text, x, y, size, colour, align = 'left', font = FONT_MONO) {
    ctx.font = `bold ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
  }

  function drawHud(state) {
    const { plane, mission } = state;
    const w = VIEW.width;
    const h = VIEW.height;
    const s = w / 1280;
    ctx.save();
    ctx.scale(1, 1);

    // Airspeed, top left.
    panel(18 * s, 16 * s, 168 * s, 64 * s);
    hudText('AIRSPEED', 30 * s, 32 * s, 11 * s, PALETTE.hudMuted, 'left', FONT);
    hudText(`${Math.round(knots(plane.speed))}`, 30 * s, 58 * s, 26 * s, PALETTE.hudGreen);
    hudText('KT', 132 * s, 62 * s, 13 * s, PALETTE.hudMuted);

    // Altitude, top right.
    panel(w - 186 * s, 16 * s, 168 * s, 64 * s);
    hudText('ALTITUDE', w - 174 * s, 32 * s, 11 * s, PALETTE.hudMuted, 'left', FONT);
    hudText(`${Math.round(feet(plane.y)).toLocaleString('en-US')}`, w - 174 * s, 58 * s, 26 * s, PALETTE.hudGreen);
    hudText('FT', w - 44 * s, 62 * s, 13 * s, PALETTE.hudMuted);

    // Heading compass, top centre.
    const compassW = 300 * s;
    const compassX = w / 2 - compassW / 2;
    panel(compassX, 16 * s, compassW, 64 * s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(compassX + 6 * s, 16 * s, compassW - 12 * s, 64 * s);
    ctx.clip();
    for (let d = -60; d <= 60; d += 15) {
      const heading = (Math.round(plane.heading / 15) * 15 + d + 360) % 360;
      const x = w / 2 + d * 3.4 * s;
      const major = heading % 45 === 0;
      ctx.strokeStyle = major ? PALETTE.hudText : PALETTE.hudMuted;
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 44 * s);
      ctx.lineTo(x, (major ? 58 : 52) * s);
      ctx.stroke();
      if (major) {
        const label = heading === 0 ? 'N' : heading === 90 ? 'E' : heading === 180 ? 'S' : heading === 270 ? 'W' : String(heading).padStart(3, '0');
        hudText(label, x, 32 * s, 12 * s, PALETTE.hudText, 'center', FONT);
      }
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.beginPath();
    ctx.moveTo(w / 2, 84 * s);
    ctx.lineTo(w / 2 - 7 * s, 70 * s);
    ctx.lineTo(w / 2 + 7 * s, 70 * s);
    ctx.closePath();
    ctx.fill();

    // Objective banner under the compass.
    hudText(objectiveText(mission), w / 2, 104 * s, 15 * s, PALETTE.hudText, 'center', FONT);

    // Score and mission clock, right under the altitude.
    panel(w - 186 * s, 92 * s, 168 * s, 52 * s);
    hudText('SCORE', w - 174 * s, 106 * s, 11 * s, PALETTE.hudMuted, 'left', FONT);
    hudText(String(mission.score).padStart(6, '0'), w - 174 * s, 128 * s, 20 * s, PALETTE.hudAmber);
    const elapsed = Math.floor(mission.elapsed);
    hudText(`${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`, w - 40 * s, 128 * s, 16 * s, PALETTE.hudText, 'right');

    // Throttle and fuel, bottom left.
    panel(18 * s, h - 108 * s, 210 * s, 92 * s);
    hudText('THROTTLE', 30 * s, h - 92 * s, 11 * s, PALETTE.hudMuted, 'left', FONT);
    ctx.fillStyle = 'rgba(157,184,204,0.25)';
    ctx.fillRect(30 * s, h - 80 * s, 186 * s, 12 * s);
    ctx.fillStyle = PALETTE.hudGreen;
    ctx.fillRect(30 * s, h - 80 * s, 186 * s * plane.throttle, 12 * s);
    hudText(`THR ${Math.round(plane.throttle * 100)}%`, 30 * s, h - 56 * s, 13 * s, PALETTE.hudText);
    hudText('FUEL', 30 * s, h - 38 * s, 11 * s, PALETTE.hudMuted, 'left', FONT);
    ctx.fillStyle = 'rgba(157,184,204,0.25)';
    ctx.fillRect(84 * s, h - 44 * s, 132 * s, 12 * s);
    ctx.fillStyle = plane.fuel < 20 ? PALETTE.hudRed : plane.fuel < 45 ? PALETTE.hudAmber : PALETTE.hudGreen;
    ctx.fillRect(84 * s, h - 44 * s, 132 * s * (plane.fuel / 100), 12 * s);
    hudText(`${Math.round(plane.fuel)}%`, 168 * s, h - 38 * s, 12 * s, PALETTE.hudText, 'left');

    // Artificial horizon, bottom right.
    const ahX = w - 96 * s;
    const ahY = h - 76 * s;
    const ahR = 52 * s;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ahX, ahY, ahR, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(ahX, ahY);
    ctx.rotate(-plane.bank * DEG);
    ctx.translate(0, plane.pitch * 1.4 * s);
    ctx.fillStyle = '#3f8fd2';
    ctx.fillRect(-ahR * 2, -ahR * 2, ahR * 4, ahR * 2);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-ahR * 2, 0, ahR * 4, ahR * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-ahR, 0);
    ctx.lineTo(ahR, 0);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(238,246,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ahX, ahY, ahR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.beginPath();
    ctx.moveTo(ahX - 16 * s, ahY);
    ctx.lineTo(ahX - 4 * s, ahY);
    ctx.lineTo(ahX, ahY - 4 * s);
    ctx.lineTo(ahX + 4 * s, ahY);
    ctx.lineTo(ahX + 16 * s, ahY);
    ctx.lineTo(ahX + 4 * s, ahY + 2 * s);
    ctx.lineTo(ahX - 4 * s, ahY + 2 * s);
    ctx.closePath();
    ctx.fill();
    hudText('ATTITUDE', ahX, ahY + ahR + 14 * s, 10 * s, PALETTE.hudMuted, 'center', FONT);

    // Vertical speed and gear, under the horizon.
    const vsFpm = Math.round(plane.vspeed * 196.85);
    hudText(`VS ${vsFpm >= 0 ? '+' : ''}${vsFpm} FPM`, ahX, ahY - ahR - 16 * s, 12 * s, PALETTE.hudText, 'center');
    hudText(`GEAR ${plane.gearDown ? 'DOWN' : 'UP'}  FLAPS ${plane.flaps ? 'ON' : 'OFF'}`, w - 186 * s, h - 118 * s, 11 * s, PALETTE.hudMuted, 'center', FONT);

    // Next-waypoint arrow when it is off screen.
    drawWaypointArrow(state);

    // Centre reticle.
    ctx.strokeStyle = 'rgba(238,246,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.42, 9 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.42 - 15 * s);
    ctx.lineTo(w / 2, h * 0.42 - 6 * s);
    ctx.moveTo(w / 2, h * 0.42 + 6 * s);
    ctx.lineTo(w / 2, h * 0.42 + 15 * s);
    ctx.moveTo(w / 2 - 15 * s, h * 0.42);
    ctx.lineTo(w / 2 - 6 * s, h * 0.42);
    ctx.moveTo(w / 2 + 6 * s, h * 0.42);
    ctx.lineTo(w / 2 + 15 * s, h * 0.42);
    ctx.stroke();

    // Warnings, centre top.
    const warnings = [];
    if (plane.stalled) warnings.push({ text: 'STALL — NOSE DOWN, THROTTLE UP', colour: PALETTE.hudRed });
    if (plane.fuel > 0 && plane.fuel < 20) warnings.push({ text: 'LOW FUEL', colour: PALETTE.hudAmber });
    if (plane.fuel <= 0) warnings.push({ text: 'FUEL EMPTY — GLIDING', colour: PALETTE.hudRed });
    const ground = groundHeight(plane.x, plane.z);
    if (!plane.onGround && plane.y - ground < 45 && plane.vspeed < -2) {
      warnings.push({ text: 'PULL UP', colour: PALETTE.hudRed });
    }
    if (warnings.length > 0 && Math.sin(state.time * 8) > -0.2) {
      hudText(warnings[0].text, w / 2, 138 * s, 20 * s, warnings[0].colour, 'center', FONT);
    }

    // Toast message from the last event, fading out.
    if (state.message && state.messageAge < 3.2) {
      ctx.globalAlpha = Math.max(0, 1 - (state.messageAge - 2.2) / 1);
      hudText(state.message, w / 2, h * 0.30, 20 * s, PALETTE.hudAmber, 'center', FONT);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawWaypointArrow(state) {
    const { plane, mission } = state;
    const waypoint = nextWaypoint(mission, plane);
    if (!waypoint || mission.complete || mission.failed) return;
    const camera = state.camera;
    const projected = project(camera, waypoint);
    const w = VIEW.width;
    const h = VIEW.height;
    const s = w / 1280;
    const onScreen = projected && projected.x > 70 && projected.x < w - 70 && projected.y > 150 && projected.y < h - 160;
    const dist = Math.round(Math.hypot(waypoint.x - plane.x, waypoint.y - plane.y, waypoint.z - plane.z));
    if (onScreen) {
      hudText(
        `${waypoint.kind === 'ring' ? `RING ${mission.ringIndex + 1}` : waypoint.strip.name.toUpperCase()} • ${dist} m`,
        projected.x,
        projected.y - 30 * s,
        13 * s,
        PALETTE.hudAmber,
        'center',
        FONT,
      );
      return;
    }
    // Off screen: an arrow on the screen edge, pointing the way.
    let dx = 0;
    let dy = -1;
    if (projected) {
      dx = projected.x - w / 2;
      dy = projected.y - h / 2;
    } else {
      const wx = waypoint.x - camera.pos.x;
      const wy = waypoint.y - camera.pos.y;
      const wz = waypoint.z - camera.pos.z;
      const forward = wx * camera.f.x + wy * camera.f.y + wz * camera.f.z;
      const right = wx * camera.r.x + wy * camera.r.y + wz * camera.r.z;
      const up = wx * camera.u.x + wy * camera.u.y + wz * camera.u.z;
      const sign = forward < 0 ? -1 : 1;
      dx = right * sign;
      dy = -up * sign;
    }
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const ax = w / 2 + dx * (w / 2 - 90 * s);
    const ay = h / 2 + dy * (h / 2 - 110 * s);
    const angle = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.beginPath();
    ctx.moveTo(16 * s, 0);
    ctx.lineTo(-10 * s, -11 * s);
    ctx.lineTo(-4 * s, 0);
    ctx.lineTo(-10 * s, 11 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    hudText(
      `${waypoint.kind === 'ring' ? `RING ${mission.ringIndex + 1}` : waypoint.strip.name.toUpperCase()} • ${dist} m`,
      ax,
      ay + 26 * s,
      13 * s,
      PALETTE.hudAmber,
      'center',
      FONT,
    );
  }

  function drawWorld(state) {
    const camera = makeCamera(state.cameraPlane ?? state.plane, VIEW.width, VIEW.height);
    state.camera = camera;
    const dusk = state.mission.def.dusk === true;
    drawSky(camera, dusk);
    drawTerrain(camera, dusk);
    drawClouds(camera, state.time, dusk);
    for (let i = 0; i < state.mission.rings.length; i += 1) {
      drawRing(camera, state.mission.rings[i], i === state.mission.ringIndex, state.time, dusk);
    }
    drawPlaneShadow(camera, state.plane);
    drawPlane(state.plane, state.time, state.planeScale ?? 1, state.planeY ?? 0.60);
  }

  function drawTitle(state) {
    // A higher, farther camera for the title: the runway and the islands
    // ahead are visible, and the plane is drawn smaller so it does not cover
    // the mission cards or the controls.
    const f = headingVector(state.plane.heading);
    state.cameraPlane = {
      ...state.plane,
      x: state.plane.x - f.x * 30,
      y: state.plane.y + 24,
      z: state.plane.z - f.z * 30,
    };
    state.planeScale = 0.55;
    state.planeY = 0.68;
    drawWorld(state);
    state.cameraPlane = null;
    state.planeScale = 1;
    state.planeY = 0.60;
    const w = VIEW.width;
    const h = VIEW.height;
    const s = w / 1280;
    ctx.fillStyle = 'rgba(6, 16, 28, 0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${64 * s}px ${FONT}`;
    ctx.fillText('SKY COURIER', w / 2, 118 * s);
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.font = `bold ${22 * s}px ${FONT}`;
    ctx.fillText('I S L A N D   R U N', w / 2, 152 * s);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `${17 * s}px ${FONT}`;
    ctx.fillText('Fly the bush plane through the rings, deliver the cargo, and bring her home.', w / 2, 186 * s);

    // Mission cards, one per key.
    const cardW = 330 * s;
    const cardH = 132 * s;
    const gap = 24 * s;
    const totalW = cardW * 3 + gap * 2;
    const startX = w / 2 - totalW / 2;
    const cardY = 232 * s;
    state.missionCards = [];
    const missions = state.missions;
    for (let i = 0; i < 3; i += 1) {
      const x = startX + i * (cardW + gap);
      const selected = state.selectedMission === i;
      ctx.fillStyle = selected ? 'rgba(255, 194, 51, 0.22)' : PALETTE.hudPanel;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, cardH, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.hudAmber : 'rgba(157,184,204,0.4)';
      ctx.lineWidth = selected ? 3 : 1;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.hudAmber;
      ctx.font = `bold ${15 * s}px ${FONT}`;
      ctx.fillText(`[${i + 1}]  ${missions[i].name.toUpperCase()}`, x + 18 * s, cardY + 30 * s);
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = `${14 * s}px ${FONT}`;
      const words = missions[i].tagline.split(' ');
      let line = '';
      let ly = cardY + 58 * s;
      for (const word of words) {
        if ((line + word).length > 34) {
          ctx.fillText(line, x + 18 * s, ly);
          ly += 20 * s;
          line = '';
        }
        line += `${word} `;
      }
      ctx.fillText(line, x + 18 * s, ly);
      state.missionCards.push({ x, y: cardY, w: cardW, h: cardH, index: i });
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${20 * s}px ${FONT}`;
    ctx.fillText('CLICK OR PRESS SPACE TO FLY', w / 2, 592 * s);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `${15 * s}px ${FONT}`;
    ctx.fillText('↑ ↓ pitch      ← → bank      W / S throttle      G gear      F flaps      mouse steers      P pause      M sound', w / 2, 626 * s);
    if (state.best > 0) {
      ctx.fillStyle = PALETTE.hudAmber;
      ctx.font = `bold ${16 * s}px ${FONT}`;
      ctx.fillText(`BEST SCORE  ${state.best.toLocaleString('en-US')}`, w / 2, 658 * s);
    }
    ctx.fillStyle = 'rgba(238,246,255,0.75)';
    ctx.font = `${13 * s}px ${FONT}`;
    ctx.fillText('An original game — no network, no downloads, just you and the islands.', w / 2, h - 24 * s);
  }

  function drawPaused(state) {
    drawWorld(state);
    drawHud(state);
    const w = VIEW.width;
    const h = VIEW.height;
    const s = w / 1280;
    ctx.fillStyle = 'rgba(6, 16, 28, 0.6)';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${44 * s}px ${FONT}`;
    ctx.fillText('PAUSED', w / 2, h / 2 - 10 * s);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `${17 * s}px ${FONT}`;
    ctx.fillText('Press P or Space to keep flying — R restarts the mission', w / 2, h / 2 + 30 * s);
  }

  function drawOver(state) {
    // The plane sits smaller and lower on the debrief, clear of the stats.
    state.planeScale = 0.7;
    state.planeY = 0.72;
    drawWorld(state);
    state.planeScale = 1;
    state.planeY = 0.60;
    const w = VIEW.width;
    const h = VIEW.height;
    const s = w / 1280;
    ctx.fillStyle = 'rgba(6, 16, 28, 0.62)';
    ctx.fillRect(0, 0, w, h);
    const { mission } = state;
    ctx.textAlign = 'center';
    ctx.fillStyle = mission.complete ? PALETTE.hudGreen : PALETTE.hudRed;
    ctx.font = `bold ${46 * s}px ${FONT}`;
    ctx.fillText(mission.complete ? 'MISSION COMPLETE' : 'CRASHED', w / 2, 168 * s);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `${18 * s}px ${FONT}`;
    ctx.fillText(
      mission.complete
        ? `${mission.def.name} — the islands are safe in your hands.`
        : mission.failReason || 'The plane is down.',
      w / 2,
      204 * s,
    );
    const rows = [
      ['Score', mission.score.toLocaleString('en-US')],
      ['Rings threaded', `${mission.ringsHit} of ${mission.rings.length}`],
      ['Landings', String(mission.landings)],
      ['Deliveries', String(mission.deliveries)],
      ['Time', `${Math.floor(mission.elapsed / 60)}:${String(Math.floor(mission.elapsed % 60)).padStart(2, '0')}`],
      ['Best score', state.best.toLocaleString('en-US')],
    ];
    ctx.font = `${19 * s}px ${FONT}`;
    let y = 262 * s;
    for (const [label, value] of rows) {
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.fillText(label, w / 2 - 20 * s, y);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(value, w / 2 + 20 * s, y);
      y += 34 * s;
    }
    if (mission.score >= state.best && mission.score > 0) {
      ctx.fillStyle = PALETTE.hudAmber;
      ctx.font = `bold ${18 * s}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('★ NEW BEST SCORE ★', w / 2, y + 8 * s);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${20 * s}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('PRESS R OR SPACE TO FLY AGAIN', w / 2, h - 96 * s);
  }

  return {
    draw(state, screen) {
      resize();
      const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
      ctx.setTransform(
        scale, 0, 0, scale,
        (canvas.width - VIEW.width * scale) / 2,
        (canvas.height - VIEW.height * scale) / 2,
      );
      // Everything below is laid out in the 1280x720 logical frame.
      if (screen === SCREEN_TITLE) drawTitle(state);
      else if (screen === SCREEN_PAUSED) drawPaused(state);
      else if (screen === SCREEN_OVER) drawOver(state);
      else {
        drawWorld(state);
        drawHud(state);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },

  };
}

// The ring radius the renderer draws, in metres — kept beside the painter.
const RING_RADIUS = 20;
