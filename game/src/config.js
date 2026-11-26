// Sky Courier — Island Run: every tuning number, colour and mission in one place.
// The game renders a fixed 1280x720 logical frame; the renderer scales it to the
// window, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Logical frame the HUD and the chase camera are laid out in. */
export const VIEW = { width: 1280, height: 720 };

/** World units are metres; the sea is y = 0 and up is +y. */
export const WORLD = {
  waterLevel: 0,
  /** How far the terrain painter looks ahead of the camera, in metres. */
  viewDistance: 1500,
  /** Terrain grid cell size, in metres. */
  cell: 50,
};

export const PLANE = {
  /** Top speed at full throttle, m/s (about 145 knots). */
  maxSpeed: 75,
  /** Speed at idle, m/s. */
  minSpeed: 18,
  /** Below this the wing stops flying and the nose drops. */
  stallSpeed: 27,
  /** How fast speed chases the throttle target, per second. */
  speedResponse: 0.55,
  /** Pitch authority, degrees per second at full stick. */
  pitchRate: 26,
  maxPitchUp: 22,
  maxPitchDown: -28,
  /** Roll authority, degrees per second at full stick. */
  rollRate: 70,
  maxBank: 55,
  /** Turn rate comes from the bank: g * tan(bank) / speed. */
  gravity: 9.81,
  /** Fuel lasts this long at full throttle, in seconds. */
  fuelSeconds: 420,
  /** Touchdown is a landing when the sink rate is under this, m/s. */
  maxLandingSink: 4.5,
  /** ...and the speed is under this, m/s. */
  maxLandingSpeed: 46,
  /** A landing that gentle earns the full landing bonus. */
  gentleSink: 1.6,
  /** Hull lost on a hard landing that still survives. */
  hardLandingDamage: 25,
};

export const RING = {
  /** Radius of a target ring, in metres. */
  radius: 20,
  /** Points for flying clean through a ring. */
  points: 250,
  /** Bonus for threading the ring near its centre. */
  centreBonus: 100,
};

export const SCORE = {
  delivery: 400,
  landingBase: 300,
  landingPerfect: 200,
  /** Time bonus paid per second under par, on timed missions. */
  timePerSecond: 5,
};

/** The three airstrips. Heading is degrees clockwise from north (-z). */
export const AIRSTRIPS = [
  {
    id: 'coral',
    name: 'Coral Bay',
    x: 0,
    z: 0,
    elevation: 14,
    heading: 0,
    length: 420,
    width: 26,
  },
  {
    id: 'palm',
    name: 'Palm Strip',
    x: 950,
    z: -1150,
    elevation: 10,
    heading: 35,
    length: 340,
    width: 22,
  },
  {
    id: 'ridge',
    name: 'Ridge Field',
    x: -1050,
    z: -1350,
    elevation: 46,
    heading: 310,
    length: 360,
    width: 22,
  },
];

/**
 * The missions. Rings are waypoints in world space (x, altitude y, z); the
 * plane must fly through them in order, then land at the mission's runway.
 * `parSeconds` is the time bonus par; `gusts` scales the storm wind.
 */
export const MISSIONS = [
  {
    id: 'rings',
    index: 0,
    name: 'Ring Run',
    tagline: 'Thread 8 rings over the islands, then land at Coral Bay.',
    rings: [
      { x: 0, y: 120, z: -500 },
      { x: 260, y: 150, z: -850 },
      { x: 620, y: 130, z: -1050 },
      { x: 950, y: 150, z: -1350 },
      { x: 700, y: 180, z: -1750 },
      { x: 250, y: 130, z: -1900 },
      { x: -350, y: 160, z: -1650 },
      { x: -650, y: 165, z: -1150 },
    ],
    landAt: 'coral',
    parSeconds: 240,
    gusts: 0,
    fuelStart: 100,
  },
  {
    id: 'hop',
    index: 1,
    name: 'Island Hop',
    tagline: 'Deliver cargo to Palm Strip and Ridge Field, then home to Coral Bay.',
    rings: [
      { x: 420, y: 130, z: -600 },
      { x: 950, y: 160, z: -900 },
    ],
    landAt: 'palm',
    landThen: ['ridge', 'coral'],
    parSeconds: 420,
    gusts: 0.15,
    fuelStart: 100,
  },
  {
    id: 'storm',
    index: 2,
    name: 'Storm Courier',
    tagline: 'Dusk run through 6 rings in gusting wind. Beat the clock.',
    rings: [
      { x: -150, y: 140, z: -600 },
      { x: -550, y: 170, z: -1000 },
      { x: -950, y: 205, z: -1400 },
      { x: -500, y: 180, z: -1850 },
      { x: 100, y: 150, z: -1700 },
      { x: 450, y: 120, z: -1200 },
    ],
    landAt: 'coral',
    parSeconds: 200,
    gusts: 1,
    fuelStart: 85,
    dusk: true,
  },
];

export const PALETTE = {
  skyTop: '#2f7fc9',
  skyMid: '#7ec0ee',
  skyHorizon: '#cfe8f7',
  duskTop: '#3a2b5c',
  duskMid: '#c65f4e',
  duskHorizon: '#f2a35e',
  sun: '#fff3c4',
  waterDeep: '#155e8a',
  waterShallow: '#2f8fb5',
  sand: '#d9c184',
  grass: '#5da24a',
  grassDry: '#8fae4e',
  forest: '#2f6b2f',
  rock: '#8a7f72',
  snow: '#eef2f5',
  runway: '#3a3f46',
  runwayLine: '#f5f5f0',
  ring: '#ffc233',
  ringNext: '#ffd94d',
  ringDone: '#7ee081',
  hudGreen: '#7dffa8',
  hudAmber: '#ffc233',
  hudRed: '#ff5d5d',
  hudPanel: 'rgba(8, 18, 30, 0.62)',
  hudText: '#eef6ff',
  hudMuted: '#9db8cc',
  planeCream: '#f7ead2',
  planeOrange: '#e86a2c',
  planeDark: '#2b2f36',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'sky-courier.best';
