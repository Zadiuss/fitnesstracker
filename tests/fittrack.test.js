'use strict';

/**
 * FitTrack Test Suite
 *
 * Uses Node's `vm` module to load the inline <script> from index.html
 * into a browser-stub context, then tests pure logic functions directly.
 * No changes to index.html are required.
 */

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');

// ── 1. Extract the main inline <script> from index.html ──────────────────────
const htmlPath = path.join(__dirname, '..', 'index.html');
const html     = fs.readFileSync(htmlPath, 'utf8');

// The main inline script is the last <script> block (no src attribute)
const lastScriptStart = html.lastIndexOf('<script>');
const lastScriptEnd   = html.lastIndexOf('</script>');
const scriptContent   = html.slice(lastScriptStart + '<script>'.length, lastScriptEnd);

if (!scriptContent.includes('function escHtml')) {
  throw new Error('Failed to extract main script from index.html');
}

// ── 2. Minimal browser-globals stub ─────────────────────────────────────────
function mockEl() {
  return {
    value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
    disabled: false, className: '', type: '',
    classList: {
      add:      () => {},
      remove:   () => {},
      toggle:   () => false,
      contains: () => false,
    },
    addEventListener:    () => {},
    removeEventListener: () => {},
    setAttribute: () => {},
    getAttribute: () => null,
    getContext:   () => ({ clearRect: () => {}, canvas: {} }),
    querySelector:    () => null,
    querySelectorAll: () => [],
    click: () => {},
    focus: () => {},
  };
}

const localStorageData = {};
const localStorageStub = {
  getItem:    k     => localStorageData[k] ?? null,
  setItem:    (k,v) => { localStorageData[k] = String(v); },
  removeItem: k     => { delete localStorageData[k]; },
  key:        ()    => null,
  get length()      { return Object.keys(localStorageData).length; },
};

const sandbox = {
  // DOM
  document: {
    getElementById:      () => mockEl(),
    querySelector:       () => mockEl(),
    querySelectorAll:    () => [],
    addEventListener:    () => {},
    removeEventListener: () => {},
    createElement:       () => mockEl(),
    body: {
      classList: { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false },
      style: {},
    },
    head: mockEl(),
  },

  // Storage
  localStorage: localStorageStub,

  // window.addEventListener (service worker registration uses this)
  addEventListener:    () => {},
  removeEventListener: () => {},

  // Navigator
  navigator: {
    serviceWorker: {
      register:   () => Promise.resolve({ scope: '/' }),
      controller: { postMessage: () => {} },
    },
  },

  // Notifications API
  Notification: {
    permission: 'default',
    requestPermission: () => Promise.resolve('default'),
  },

  // Third-party library stubs
  Chart: class {
    constructor() {}
    destroy() {}
    static register() {}
  },
  Html5Qrcode: class {
    constructor() {}
    start()  { return Promise.resolve(); }
    stop()   { return Promise.resolve(); }
    clear()  {}
    get isScanning() { return false; }
  },
  emailjs: { init: () => {}, send: () => Promise.resolve() },

  // Network / timers / audio
  fetch:         () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
  setTimeout:    () => 0,
  clearTimeout:  () => {},
  setInterval:   () => 0,
  clearInterval: () => {},
  AudioContext: class {
    createOscillator() {
      return {
        connect: () => {},
        start:   () => {},
        stop:    () => {},
        frequency: { setValueAtTime: () => {} },
      };
    }
    createGain() {
      return {
        connect: () => {},
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      };
    }
    get currentTime() { return 0; }
    destination = {};
  },

  // Native JS globals (pass-through)
  console,
  Date, Math, JSON,
  parseInt, parseFloat, String, Number, Boolean, isNaN, isFinite,
  Array, Object, Promise, Error, TypeError, RangeError,
  RegExp, Map, Set, WeakMap, WeakSet, Symbol,
  encodeURIComponent, decodeURIComponent,
};

// window / self must reference the sandbox itself
sandbox.window = sandbox;
sandbox.self   = sandbox;

// ── 3. Execute the app script ────────────────────────────────────────────────
vm.createContext(sandbox);
try {
  vm.runInContext(scriptContent, sandbox);
} catch (err) {
  // Non-fatal: some init code may fail (e.g. DOM queries), but
  // pure functions are hoisted and still available on the sandbox.
  // Uncomment to debug: console.warn('Script init warning:', err.message);
}

// ── 4. Reset localStorage before every test ──────────────────────────────────
beforeEach(() => {
  Object.keys(localStorageData).forEach(k => delete localStorageData[k]);
});

// ── 5. Sanity check: verify the script loaded key functions ──────────────────
describe('Setup: functions loaded from index.html', () => {
  test('escHtml is a function', () => expect(typeof sandbox.escHtml).toBe('function'));
  test('calcBMR is a function',  () => expect(typeof sandbox.calcBMR).toBe('function'));
  test('computePRs is a function', () => expect(typeof sandbox.computePRs).toBe('function'));
  test('_recipeTotalsFromIngredients is a function', () =>
    expect(typeof sandbox._recipeTotalsFromIngredients).toBe('function'));
});

// ─────────────────────────────────────────────────────────────────────────────
// TEST SUITES
// ─────────────────────────────────────────────────────────────────────────────

// ── escHtml ──────────────────────────────────────────────────────────────────
describe('escHtml', () => {
  const fn = (...a) => sandbox.escHtml(...a);

  test('escapes ampersand',     () => expect(fn('a & b')).toBe('a &amp; b'));
  test('escapes less-than',     () => expect(fn('<div>')).toBe('&lt;div&gt;'));
  test('escapes greater-than',  () => expect(fn('x > y')).toBe('x &gt; y'));
  test('escapes double-quote',  () => expect(fn('"hi"')).toBe('&quot;hi&quot;'));
  test('empty string unchanged',() => expect(fn('')).toBe(''));
  test('safe text unchanged',   () => expect(fn('hello world')).toBe('hello world'));
  test('coerces number to string', () => expect(fn(42)).toBe('42'));
  test('escapes XSS payload', () =>
    expect(fn('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

// ── fmtDate ──────────────────────────────────────────────────────────────────
describe('fmtDate', () => {
  const fn = (...a) => sandbox.fmtDate(...a);

  test('formats January date',              () => expect(fn('2026-01-15')).toBe('Jan 15, 2026'));
  test('formats December date',             () => expect(fn('2026-12-01')).toBe('Dec 1, 2026'));
  test('formats mid-year date',             () => expect(fn('2000-07-04')).toBe('Jul 4, 2000'));
  test('strips leading zero from day',      () => expect(fn('2026-03-09')).toBe('Mar 9, 2026'));

  test('all 12 months formatted correctly', () => {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    months.forEach((name, i) => {
      const mm = String(i + 1).padStart(2, '0');
      expect(fn(`2026-${mm}-10`)).toBe(`${name} 10, 2026`);
    });
  });
});

// ── today ────────────────────────────────────────────────────────────────────
describe('today', () => {
  test('returns a string in YYYY-MM-DD format', () =>
    expect(sandbox.today()).toMatch(/^\d{4}-\d{2}-\d{2}$/));
  test('matches the current ISO date', () =>
    expect(sandbox.today()).toBe(new Date().toISOString().slice(0, 10)));
});

// ── calcBMR (Mifflin-St Jeor) ────────────────────────────────────────────────
describe('calcBMR (Mifflin-St Jeor)', () => {
  const fn = (...a) => sandbox.calcBMR(...a);

  // male:   (10×kg) + (6.25×cm) − (5×age) + 5
  // female: (10×kg) + (6.25×cm) − (5×age) − 161
  test('male:   70 kg, 175 cm, 25 y → 1673.75', () =>
    expect(fn('male',   70, 175, 25)).toBeCloseTo(1673.75, 2));
  test('female: 60 kg, 162 cm, 30 y → 1301.5',  () =>
    expect(fn('female', 60, 162, 30)).toBeCloseTo(1301.5, 2));
  test('female BMR is lower than male at same inputs', () =>
    expect(fn('female', 70, 175, 25)).toBeLessThan(fn('male', 70, 175, 25)));
  test('heavier person has higher BMR', () =>
    expect(fn('male', 90, 175, 25)).toBeGreaterThan(fn('male', 70, 175, 25)));
  test('older person has lower BMR', () =>
    expect(fn('male', 70, 175, 50)).toBeLessThan(fn('male', 70, 175, 25)));
});

// ── calcBMR_HB (Harris-Benedict) ─────────────────────────────────────────────
describe('calcBMR_HB (Harris-Benedict)', () => {
  const fn = (...a) => sandbox.calcBMR_HB(...a);

  // male:   (13.397×kg) + (4.799×cm) − (5.677×age) + 88.362
  // female: (9.247×kg)  + (3.098×cm) − (4.330×age) + 447.593
  test('male:   70 kg, 175 cm, 25 y → 1724.05', () =>
    expect(fn('male',   70, 175, 25)).toBeCloseTo(1724.05, 1));
  test('female: 60 kg, 162 cm, 30 y → 1374.39', () =>
    expect(fn('female', 60, 162, 30)).toBeCloseTo(1374.39, 1));
  test('female BMR is lower than male at same inputs', () =>
    expect(fn('female', 70, 175, 25)).toBeLessThan(fn('male', 70, 175, 25)));
});

// ── proteinRange ─────────────────────────────────────────────────────────────
describe('proteinRange', () => {
  const fn = (...a) => sandbox.proteinRange(...a);

  // moderate: { min: 1.3, max: 1.6 }
  // 70 kg → low = round(91) = 91, hi = round(112) = 112, mid = round(101.5) = 102
  test('moderate, 70 kg → low=91 hi=112 mid=102', () => {
    const r = fn(70, 'moderate');
    expect(r.low).toBe(91);
    expect(r.hi).toBe(112);
    expect(r.mid).toBe(102);
  });

  // athlete: { min: 1.8, max: 2.2 }
  // 80 kg → low = 144, hi = 176, mid = 160
  test('athlete, 80 kg → low=144 hi=176 mid=160', () => {
    const r = fn(80, 'athlete');
    expect(r.low).toBe(144);
    expect(r.hi).toBe(176);
    expect(r.mid).toBe(160);
  });

  test('low ≤ mid ≤ hi for every activity level', () => {
    ['sedentary','light','moderate','active','athlete'].forEach(level => {
      const r = fn(75, level);
      expect(r.low).toBeLessThanOrEqual(r.mid);
      expect(r.mid).toBeLessThanOrEqual(r.hi);
    });
  });

  test('unknown activity key falls back to moderate', () => {
    const r1 = fn(70, 'unknown_key');
    const r2 = fn(70, 'moderate');
    expect(r1.low).toBe(r2.low);
    expect(r1.hi).toBe(r2.hi);
  });

  test('label is a non-empty string', () => {
    const r = fn(70, 'active');
    expect(typeof r.label).toBe('string');
    expect(r.label.length).toBeGreaterThan(0);
  });
});

// ── weekRange ────────────────────────────────────────────────────────────────
describe('weekRange', () => {
  const fn = () => sandbox.weekRange();

  test('returns an object with start and end', () => {
    expect(fn()).toHaveProperty('start');
    expect(fn()).toHaveProperty('end');
  });

  test('start and end are valid YYYY-MM-DD strings', () => {
    const { start, end } = fn();
    expect(start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('start is a Monday', () => {
    const { start } = fn();
    expect(new Date(start + 'T12:00:00Z').getUTCDay()).toBe(1);
  });

  test('end is a Sunday', () => {
    const { end } = fn();
    expect(new Date(end + 'T12:00:00Z').getUTCDay()).toBe(0);
  });

  test('end is exactly 6 days after start', () => {
    const { start, end } = fn();
    const diff = (new Date(end) - new Date(start)) / (1000 * 60 * 60 * 24);
    expect(diff).toBe(6);
  });

  test('today falls within the week range', () => {
    const { start, end } = fn();
    const todayStr = sandbox.today();
    expect(todayStr >= start && todayStr <= end).toBe(true);
  });
});

// ── inWeek ───────────────────────────────────────────────────────────────────
describe('inWeek', () => {
  const fn = (...a) => sandbox.inWeek(...a);

  test('today is in the current week',                  () => expect(fn(sandbox.today())).toBe(true));
  test('a date far in the past is not in current week', () => expect(fn('1990-01-01')).toBe(false));
  test('a date far in the future is not in week',       () => expect(fn('2099-12-31')).toBe(false));
});

// ── _msUntil ─────────────────────────────────────────────────────────────────
describe('_msUntil', () => {
  const fn = (...a) => sandbox._msUntil(...a);
  const DAY_MS = 24 * 60 * 60 * 1000;

  test('returns a positive number',                () => expect(fn('09:00')).toBeGreaterThan(0));
  test('returns at most 24 h in milliseconds',     () => expect(fn('09:00')).toBeLessThanOrEqual(DAY_MS));
  test('midnight (00:00) returns a valid ms value',() => { const ms = fn('00:00'); expect(ms).toBeGreaterThan(0); expect(ms).toBeLessThanOrEqual(DAY_MS); });
  test('23:59 returns a valid ms value',           () => { const ms = fn('23:59'); expect(ms).toBeGreaterThan(0); expect(ms).toBeLessThanOrEqual(DAY_MS); });
});

// ── computePRs ───────────────────────────────────────────────────────────────
describe('computePRs', () => {
  const fn = (...a) => sandbox.computePRs(...a);

  test('empty array returns empty object', () =>
    expect(fn([])).toEqual({}));

  test('single entry becomes the PR for that exercise', () => {
    const prs = fn([{ exercise: 'Bench Press', date: '2026-01-01', id: 1, weight: 100, reps: 5 }]);
    expect(prs['Bench Press']).toEqual({ weight: 100, reps: 5, date: '2026-01-01', id: 1 });
  });

  test('higher weight replaces the previous PR', () => {
    const prs = fn([
      { exercise: 'Bench Press', date: '2026-01-01', id: 1, weight: 100, reps: 5 },
      { exercise: 'Bench Press', date: '2026-01-08', id: 2, weight: 110, reps: 3 },
    ]);
    expect(prs['Bench Press'].weight).toBe(110);
    expect(prs['Bench Press'].id).toBe(2);
  });

  test('same weight with more reps replaces the PR', () => {
    const prs = fn([
      { exercise: 'Squat', date: '2026-01-01', id: 1, weight: 120, reps: 3 },
      { exercise: 'Squat', date: '2026-01-08', id: 2, weight: 120, reps: 5 },
    ]);
    expect(prs['Squat'].reps).toBe(5);
    expect(prs['Squat'].id).toBe(2);
  });

  test('multiple exercises get separate PRs', () => {
    const prs = fn([
      { exercise: 'Bench Press', date: '2026-01-01', id: 1, weight: 100, reps: 5 },
      { exercise: 'Squat',       date: '2026-01-01', id: 2, weight: 150, reps: 5 },
      { exercise: 'Deadlift',    date: '2026-01-01', id: 3, weight: 180, reps: 3 },
    ]);
    expect(Object.keys(prs)).toHaveLength(3);
    expect(prs['Bench Press'].weight).toBe(100);
    expect(prs['Squat'].weight).toBe(150);
    expect(prs['Deadlift'].weight).toBe(180);
  });

  test('set-based data (setData) picks the highest weight across sets', () => {
    const prs = fn([{
      exercise: 'Overhead Press', date: '2026-01-01', id: 1,
      setData: [
        { weight: 60, reps: 8 },
        { weight: 70, reps: 5 },
        { weight: 65, reps: 6 },
      ],
    }]);
    expect(prs['Overhead Press'].weight).toBe(70);
    expect(prs['Overhead Press'].reps).toBe(5);
  });
});

// ── _recipeTotalsFromIngredients ──────────────────────────────────────────────
describe('_recipeTotalsFromIngredients', () => {
  const fn = (...a) => sandbox._recipeTotalsFromIngredients(...a);

  test('empty array → zeroed calories and null macros', () =>
    expect(fn([])).toEqual({
      calories: 0,
      protein: null, carbs: null, fat: null,
      sodium: null, fiber: null, sugar: null,
    }));

  test('single ingredient with all fields sums correctly', () => {
    const t = fn([{ calories: 200, protein: 30, carbs: 20, fat: 8, sodium: 400, fiber: 3, sugar: 5 }]);
    expect(t.calories).toBe(200);
    expect(t.protein).toBe(30);
    expect(t.carbs).toBe(20);
    expect(t.fat).toBe(8);
    expect(t.sodium).toBe(400);
    expect(t.fiber).toBe(3);
    expect(t.sugar).toBe(5);
  });

  test('multiple ingredients accumulate correctly', () => {
    const t = fn([
      { calories: 165, protein: 31, carbs: 0,  fat: 3.6, sodium: 74,  fiber: 0,   sugar: 0   },
      { calories: 216, protein: 5,  carbs: 45, fat: 1.8, sodium: 10,  fiber: 3.5, sugar: 0.7 },
    ]);
    expect(t.calories).toBe(381);
    expect(t.protein).toBeCloseTo(36, 1);
    expect(t.carbs).toBeCloseTo(45, 1);
    expect(t.sodium).toBeCloseTo(84, 1);
    expect(t.fiber).toBeCloseTo(3.5, 1);
  });

  test('null fields in ingredient stay null if no ingredient sets them', () => {
    const t = fn([
      { calories: 100, protein: 20, carbs: null, fat: null, sodium: null, fiber: null, sugar: null },
    ]);
    expect(t.protein).toBe(20);
    expect(t.carbs).toBeNull();
    expect(t.fat).toBeNull();
    expect(t.sodium).toBeNull();
  });

  test('mixing null and non-null fields across ingredients', () => {
    const t = fn([
      { calories: 100, protein: 15, carbs: null, fat: null, sodium: null, fiber: null, sugar: null },
      { calories: 80,  protein: null, carbs: 10, fat: 2,   sodium: null, fiber: null, sugar: null },
    ]);
    expect(t.calories).toBe(180);
    expect(t.protein).toBe(15);
    expect(t.carbs).toBe(10);
    expect(t.fat).toBe(2);
    expect(t.sodium).toBeNull();
  });
});

// ── _recipeTotals ─────────────────────────────────────────────────────────────
describe('_recipeTotals', () => {
  const fn = (...a) => sandbox._recipeTotals(...a);

  test('sums a recipe with ingredients', () => {
    const recipe = {
      id: 1, name: 'Test Bowl', servings: 2,
      ingredients: [
        { calories: 300, protein: 40, carbs: 30, fat: 10, sodium: 500, fiber: 5, sugar: 8 },
      ],
    };
    const t = fn(recipe);
    expect(t.calories).toBe(300);
    expect(t.protein).toBe(40);
    expect(t.sodium).toBe(500);
  });

  test('empty ingredients array returns zeroed calories', () => {
    expect(fn({ ingredients: [] }).calories).toBe(0);
    expect(fn({ ingredients: [] }).protein).toBeNull();
  });

  test('missing ingredients key treated as empty', () => {
    expect(fn({}).calories).toBe(0);
  });
});
