// Keyboard and mouse: the stick, the throttle, the gear, and the menu keys.
// The mouse steers too — hold the left button and the plane banks toward the
// cursor — and the wheel works the throttle.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_MISSION_1 = 16;
export const ACTION_MISSION_2 = 32;
export const ACTION_MISSION_3 = 64;

/** Control state the flight model reads every step. */
export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let throttle = 0;
  let gear = true;
  let flaps = false;
  let mouseSteer = false;
  let mouseX = 0;
  let mouseY = 0;
  let mouseDown = false;
  let clicked = false;

  function keyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyR') {
      actions |= ACTION_RESTART;
    } else if (event.code === 'KeyM') {
      actions |= ACTION_MUTE;
    } else if (event.code === 'Digit1') {
      actions |= ACTION_MISSION_1;
    } else if (event.code === 'Digit2') {
      actions |= ACTION_MISSION_2;
    } else if (event.code === 'Digit3') {
      actions |= ACTION_MISSION_3;
    } else if (event.code === 'KeyG') {
      gear = !gear;
    } else if (event.code === 'KeyF') {
      flaps = !flaps;
    } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown' || event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
    }
  }

  function keyUp(event) {
    keys.delete(event.code);
  }

  function wheel(event) {
    throttle = Math.max(0, Math.min(1, throttle + (event.deltaY < 0 ? 0.06 : -0.06)));
    event.preventDefault();
  }

  function mouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width - 0.5;
    mouseY = (event.clientY - rect.top) / rect.height - 0.5;
    mouseSteer = mouseDown;
  }

  function mouseDownHandler(event) {
    mouseDown = true;
    mouseSteer = true;
    if (event.button === 0) {
      actions |= ACTION_CONFIRM;
      clicked = true;
    }
    mouseMove(event);
  }

  function mouseUpHandler() {
    mouseDown = false;
    mouseSteer = false;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDownHandler);
  window.addEventListener('mouseup', mouseUpHandler);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** One-shot actions since the last read; reading clears them. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** True when the last confirm came from a mouse click (not a key). */
    takeClick() {
      const was = clicked;
      clicked = false;
      return was;
    },
    /** The stick and throttle for this step. */
    control() {
      if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) {
        throttle = Math.min(1, throttle + 0.008);
      }
      if (keys.has('KeyS') || keys.has('ControlLeft')) {
        throttle = Math.max(0, throttle - 0.008);
      }
      let pitch = 0;
      let roll = 0;
      if (keys.has('ArrowUp')) pitch += 1;
      if (keys.has('ArrowDown')) pitch -= 1;
      if (keys.has('ArrowLeft')) roll -= 1;
      if (keys.has('ArrowRight')) roll += 1;
      if (mouseSteer) {
        roll += Math.max(-1, Math.min(1, mouseX * 3));
        pitch += Math.max(-1, Math.min(1, -mouseY * 3));
      }
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        throttle,
        gear,
        flaps,
      };
    },
    setThrottle(value) {
      throttle = Math.max(0, Math.min(1, value));
    },
    get gear() {
      return gear;
    },
    get flaps() {
      return flaps;
    },
    get mouse() {
      return { x: mouseX, y: mouseY, down: mouseDown };
    },
  };
}
