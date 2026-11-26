// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and game over.
//
// ?seed=N fixes the cloud layout. ?shot=start|play|land|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { AIRSTRIPS, BEST_KEY, MISSIONS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createPlane, EVENT_CRASH, EVENT_FUEL_EMPTY, EVENT_HARD, EVENT_LANDED, EVENT_RING, stepPlane } from './flight.js';
import {
  ACTION_CONFIRM,
  ACTION_MISSION_1,
  ACTION_MISSION_2,
  ACTION_MISSION_3,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_RESTART,
  createInput,
} from './input.js';
import { MISSION_EVENT_COMPLETE, MISSION_EVENT_DELIVERY, MISSION_EVENT_RING, createMission, stepMission } from './missions.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { headingVector } from './terrain.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();
void createRandom(seed);

/** The session: one mission run, its plane, and the step that advances both. */
function createSession() {
  const session = {
    missionIndex: 0,
    mission: createMission(0),
    plane: null,
    message: '',
    messageAge: 99,
    windPhase: Math.random() * Math.PI * 2,
    reset(missionIndex) {
      session.missionIndex = missionIndex;
      session.mission = createMission(missionIndex);
      const start = AIRSTRIPS.find((strip) => strip.id === session.mission.def.landAt);
      session.plane = createPlane(start, session.mission.def.fuelStart);
      session.message = '';
      session.messageAge = 99;
      session.windPhase = Math.random() * Math.PI * 2;
    },
    /** Put the plane on short final for the mission's landing strip. */
    placeOnFinal() {
      const target = AIRSTRIPS.find((strip) => strip.id === session.mission.def.landAt);
      const f = headingVector(target.heading);
      session.plane.x = target.x - f.x * (target.length / 2 + 350);
      session.plane.z = target.z - f.z * (target.length / 2 + 350);
      session.plane.y = target.elevation + 45;
      session.plane.heading = target.heading;
      session.plane.pitch = -4;
      session.plane.bank = 0;
      session.plane.speed = 44;
      session.plane.throttle = 0.35;
      session.plane.gearDown = true;
      session.plane.flaps = true;
      session.plane.onGround = false;
      session.plane.fuel = 62;
      session.mission.ringIndex = session.mission.rings.length;
      session.mission.rings.forEach((ring) => {
        ring.done = true;
      });
      session.mission.ringsHit = session.mission.rings.length;
      session.mission.score = 2000;
    },
    /** One fixed step; returns the mission events for this step. */
    step(dt, control) {
      const gustStrength = session.mission.def.gusts * 9;
      const wind = gustStrength * Math.sin(session.plane.time * 0.5 + session.windPhase)
        + gustStrength * 0.5 * Math.sin(session.plane.time * 1.7 + session.windPhase * 2);
      const flightEvents = stepPlane(session.plane, dt, control, wind);
      const missionEvents = stepMission(session.mission, session.plane, flightEvents);
      if (session.mission.lastMessage) {
        session.message = session.mission.lastMessage;
        session.messageAge = 0;
      }
      session.messageAge += dt;
      if (flightEvents & EVENT_RING) audio.ring();
      if (flightEvents & EVENT_LANDED) audio.land();
      if (flightEvents & EVENT_HARD) audio.hard();
      if (flightEvents & EVENT_CRASH) audio.crash();
      if (flightEvents & EVENT_FUEL_EMPTY) audio.warn();
      if (missionEvents & MISSION_EVENT_COMPLETE) audio.fanfare();
      void MISSION_EVENT_RING;
      void MISSION_EVENT_DELIVERY;
      return missionEvents;
    },
  };
  session.reset(0);
  return session;
}

const session = createSession();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** The one render state, refreshed every frame so the title can read its cards. */
const renderState = {
  plane: null,
  mission: null,
  missions: MISSIONS,
  selectedMission: 0,
  time: 0,
  message: '',
  messageAge: 99,
  best: 0,
  camera: null,
  missionCards: [],
};

function syncRenderState(best, selectedMission) {
  renderState.plane = session.plane;
  renderState.mission = session.mission;
  renderState.selectedMission = selectedMission;
  renderState.time = session.plane.time;
  renderState.message = session.message;
  renderState.messageAge = session.messageAge;
  renderState.best = best;
}

function stateForRender(best, selectedMission) {
  syncRenderState(best, selectedMission);
  return renderState;
}

function runShot(name) {
  const scene = stageShot(name, session);
  const state = stateForRender(scene.best, 0);
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let selectedMission = 0;
  let accumulator = 0;
  let last = performance.now();
  let wasStalled = false;
  let wasLowFuel = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each event.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    session.reset(selectedMission);
    input.setThrottle(0);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing ${MISSIONS[selectedMission].name}. ${MISSIONS[selectedMission].tagline}`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (session.mission.score > best) {
      best = session.mission.score;
      saveBest(best);
    }
    announce(
      session.mission.complete
        ? `Mission complete. Score ${session.mission.score}. Best ${best}.`
        : `Crashed. ${session.mission.failReason} Score ${session.mission.score}.`,
    );
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_MISSION_1) selectedMission = 0;
      if (actions & ACTION_MISSION_2) selectedMission = 1;
      if (actions & ACTION_MISSION_3) selectedMission = 2;
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        // A click on a mission card picks that mission; a key just starts.
        if (input.takeClick()) {
          const mouse = input.mouse;
          const rect = canvas.getBoundingClientRect();
          const scale = Math.min(rect.width / 1280, rect.height / 720);
          const offsetX = (rect.width - 1280 * scale) / 2;
          const offsetY = (rect.height - 720 * scale) / 2;
          const mx = (mouse.x + 0.5) * rect.width;
          const my = (mouse.y + 0.5) * rect.height;
          let picked = -1;
          for (const card of renderState.missionCards) {
            if (
              mx >= offsetX + card.x * scale &&
              mx <= offsetX + (card.x + card.w) * scale &&
              my >= offsetY + card.y * scale &&
              my <= offsetY + (card.y + card.h) * scale
            ) {
              picked = card.index;
            }
          }
          if (picked >= 0) selectedMission = picked;
        }
        startGame();
      }
      return;
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(control) {
    if (screen === SCREEN_TITLE) {
      // The title idles on the runway: the engine is off, the world is still.
      return;
    }
    session.step(STEP, control);
    const plane = session.plane;
    if (plane.stalled && !wasStalled) {
      audio.warn();
      announce('Stall warning.');
    }
    wasStalled = plane.stalled;
    if (plane.fuel < 20 && plane.fuel > 0 && !wasLowFuel) {
      audio.warn();
      announce('Low fuel.');
    }
    wasLowFuel = plane.fuel < 20;
    if (plane.crashed || session.mission.complete) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    const control = input.control();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(control);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.update(control.throttle, session.plane.speed, screen === SCREEN_PLAY);
    renderer.draw(stateForRender(best, selectedMission), screen);
  }

  // Leaving the tab pauses a running game rather than letting it fly unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sky Courier Island Run. Choose a mission, then press Space or click to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
