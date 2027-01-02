/* nicFW layout language: compiler, and a renderer that works only from the compiled bytes.
   The pixels are drawn by the radio's own C code (vector_text.c, shapes.c), built as WebAssembly in drawing.js.
   Works in a browser (window.UI) and in Node. */
const UI = (() => {
'use strict';

/* ------------------------------------------------------------------ names known to the firmware */
const GLOBALS = ['time', 'voltage', 'tx_time', 'vfo_count', 'radio.squelch', 'radio.signal_level', 'radio.smeter', 'radio.dbm', 'time.hour', 'time.minute', 'time.second', 'radio.op_mode'];
const FIELDS = ['state', 'letter', 'channel_name', 'rx_frequency', 'rx_tone', 'modulation', 'bandwidth', 'smeter',
  'channel_number', 'tx_power', 'mode', 'tx_frequency', 'tx_tone', 'busy_lock', 'reversed', 'scramble', 'pttid', 'pttid_type',
  'group_name', 'group_number', 'signal_level', 'dbm', 'heard_tone', 'step', 'pttid_code'];
const ROLES = ['', 'a', 'b', 'c', 'active', 'inactive1', 'inactive2'];
const STATES = ['none', 'squelch_closed', 'squelch_open', 'scanning', 'scan_monitor', 'transmit'];
const OFFON = ['off', 'on'];
/* Fields held as a number: the words a condition can test, and the text that is shown */
const ENUMS = { op_mode: ['normal', 'scanning', 'transmit'], state: STATES, mode: ['frequency', 'channel', 'group'], modulation: ['FM', 'AM', 'USB', 'LSB'], bandwidth: ['wide', 'narrow'],
  pttid: ['none', 'bot', 'eot', 'both'], pttid_type: ['DTMF', 'MDC1200'], busy_lock: OFFON, reversed: OFFON, scramble: OFFON,
  rx_tone: ['none'], tx_tone: ['none'], heard_tone: ['none'], tx_power: ['no_transmit', 'zero', 'very_low', 'low', 'medium', 'high', 'very_high'] };
const LABELS = { op_mode: ['Normal', 'Scanning', 'Transmit'], state: ['', 'Squelch closed', 'Squelch open', 'Scanning', 'Scan monitor', 'Transmit'], mode: ['Frequency', 'Channel', 'Group'],
  modulation: ['FM', 'AM', 'USB', 'LSB'], bandwidth: ['Wide', 'Narrow'], pttid: ['None', 'BOT', 'EOT', 'Both'], pttid_type: ['DTMF', 'MDC1200'],
  busy_lock: ['Off', 'On'], reversed: ['Off', 'On'],
  tx_power: ['No transmit', 'Zero', 'Very low', 'Low', 'Medium', 'High', 'Very high'] };
/* The icons by number, as in nicfw_icon_font.h. The numbers are stored in layouts: only add at the end */
const ICONS = ['none', 'transmit', 'receive', 'scan', 'busy_lock', 'reversed', 'scramble', 'ctcss', 'dcs', 'frequency_mode', 'channel_mode', 'group_mode',
  'power_0', 'power_1', 'power_2', 'power_3', 'power_4', 'power_5', 'power_6'];
/* An icon element can also take a VFO field: the icon for each of its values */
const ICON_OF = { state: ['none', 'none', 'receive', 'scan', 'scan', 'transmit'], mode: ['frequency_mode', 'channel_mode', 'group_mode'],
  tx_power: ['power_0', 'power_1', 'power_2', 'power_3', 'power_4', 'power_5', 'power_6'],
  busy_lock: ['none', 'busy_lock'], reversed: ['none', 'reversed'], scramble: ['none', 'scramble'], rx_tone: ['none', 'ctcss', 'dcs'], tx_tone: ['none', 'ctcss', 'dcs'], heard_tone: ['none', 'ctcss', 'dcs'] };
const TENTHS = ['voltage'];
/* the fields of a VFO that can be used in a sum */
const NUMBERS = ['rx_frequency', 'tx_frequency', 'smeter', 'channel_number', 'group_number', 'signal_level', 'dbm', 'step'];
const OLD = { battery: 'voltage' };                     // names that changed: layouts written with the old one still work
const OPS = ['==', '!=', '<', '>', '<=', '>='];
const BUILTIN = [['BLACK', 0, 0, 0], ['WHITE', 255, 255, 255], ['RED', 255, 0, 0], ['GREEN', 0, 255, 0], ['BLUE', 0, 0, 255], ['YELLOW', 255, 255, 0],
  ['ORANGE', 255, 128, 0], ['PURPLE', 192, 96, 255], ['GRAY', 150, 150, 150], ['CYAN', 0, 255, 255], ['DARK_GRAY', 32, 36, 44]];
/* the parts of a meter: [default, least, most], and the colours with their defaults */
const SEGMENTS = { segment_width: [3, 1, 40], segment_gap: [0, 0, 20] };
const SHADES = { left_color: 'GREEN', middle_color: 'YELLOW', right_color: 'RED', unlit_color: 'DARK_GRAY' };
const MOVED = { segment_width: 'segment_width', segment_gap: 'segment_gap', meter_left: 'left_color', meter_middle: 'middle_color', meter_right: 'right_color', meter_unlit: 'unlit_color' };   // these were settings once
const NOCOL = 127, AND = 0xf0, OR = 0xf1, NOT = 0xf2;
const PROPS = {
  text: ['x', 'y', 'align', 'font', 'font_height', 'font_width', 'font_weight', 'italic', 'color', 'value', 'decimals', 'from', 'to', 'width', 'narrow', 'scroll', 'height', 'valign'],
  icon: ['x', 'y', 'align', 'font', 'font_height', 'font_width', 'font_weight', 'color', 'value', 'height', 'valign'],
  row: ['x', 'y', 'align', 'width', 'narrow', 'scroll', 'height', 'valign'],
  box: ['x', 'y', 'width', 'height', 'corner', 'fill', 'outline', 'line_width'],
  circle: ['x', 'y', 'radius', 'fill', 'outline', 'line_width'],
  line: ['x', 'y', 'x2', 'y2', 'length', 'angle', 'start', 'line_width', 'color'],
  bar: ['x', 'y', 'width', 'height', 'color', 'background', 'value', 'min', 'max'],
  meter: ['x', 'y', 'width', 'height', 'value', 'min', 'max', 'segment_width', 'segment_gap', 'left_color', 'middle_color', 'right_color', 'unlit_color', 'graduation'],
  area: ['x', 'y', 'width', 'height'], view: ['x', 'y'],
  font: ['height', 'width', 'weight'], setting: ['label', 'type', 'default', 'values', 'min', 'max', 'step'] };

const rgb = (r, g, b) => ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
const bytesOf = s => Array.from(new TextEncoder().encode(s), c => String.fromCharCode(c)).join('');   // UTF-8, one character per byte
const textOf = s => new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0)));
const round = x => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };  // halves go to the even number
const tone = v => !v ? '' : v & 0x8000 ? 'D' + (v & 511).toString(8).padStart(3, '0') + (v & 0x4000 ? 'I' : '') : `${Math.floor(v / 10)}.${v % 10}`;

class LayoutError extends Error { constructor(line, text) { super(text); this.line = line; } }
const fail = (line, text) => { throw new LayoutError(line, text); };

/* ------------------------------------------------------------------ text to tree */
function lex(src) {
  const re = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"\n]*"|#[0-9A-Fa-f]{6}\b|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|==|!=|<=|>=|&&|\|\||[-{}():;,+*/=<>!?]/y;
  const tk = [], ln = [];
  let p = 0, n = 1, m;
  while (p < src.length && (re.lastIndex = p, m = re.exec(src))) {
    const s = m[0];
    p += s.length;
    if (!/^(\s|\/\/|\/\*)/.test(s)) { tk.push(s); ln.push(n); }
    n += s.split('\n').length - 1;
  }
  if (p < src.length) fail(n, src[p] === '"' ? 'a closing quote is missing' : `did not expect "${src.slice(p, p + 10).split(/\s/)[0]}"`);
  tk.push('end of the file'); ln.push(n);
  return [tk, ln];
}

function parse(src) {
  const [tk, ln] = lex(src);
  let p = 0;
  const take = want => {
    if (want && tk[p] !== want) fail(ln[p], `expected "${want}" before "${tk[p]}"`);
    return tk[p++];
  };
  const upto = end => {
    const start = p;
    let depth = 0, ask = false;
    while (depth || tk[p] !== end) {
      if (['{', '}', ';', 'end of the file'].includes(tk[p])) fail(ln[p - 1], `expected "${end}" after "${tk[p - 1]}"`);
      if (end === ';' && tk[p] === ':' && !ask) {
        const two = p - start > 1;
        fail(two ? ln[p - 2] : ln[p], `expected ";" after "${two ? tk[p - 2] : tk[p - 1]}"`);
      }
      if (tk[p] === '?') ask = true;
      depth += tk[p] === '(' ? 1 : tk[p] === ')' ? -1 : 0;
      p++;
    }
    p++;
    return tk.slice(start, p - 1);
  };
  const empty = () => ({ props: new Map(), items: [] });
  const block = () => {
    take('{');
    const b = empty();
    while (tk[p] !== '}') {
      const line = ln[p], t = take();
      if (t === 'end of the file') fail(line, 'a "}" is missing');
      if (t === 'if') {
        const arms = [];
        for (;;) {
          take('(');
          const c = upto(')');
          arms.push([c, block()]);
          if (tk[p] !== 'else') break;
          take();
          if (tk[p] !== 'if') { arms.push([null, block()]); break; }
          take();
        }
        b.items.push({ kind: 'if', arms, line, end: ln[p - 1] });
      } else if (t === 'else') fail(line, '"else" without an "if" before it');
      else if (tk[p] === ':') {
        take();
        if (b.props.has(t)) fail(line, `"${t}" is given twice`);
        b.props.set(t, { v: upto(';'), line });
      } else b.items.push(item(t, line));
    }
    take();
    return b;
  };
  const item = (kind, line) => {
    const n = { kind, line, name: null, arg: null, body: empty() };
    if (!['(', '{', ';', '=', 'end of the file'].includes(tk[p])) n.name = take();
    if (tk[p] === '(') { take(); n.arg = take(); take(')'); }
    if (tk[p] === '=') { take(); n.value = upto(';'); }
    else if (tk[p] === ';') take();
    else n.body = block();
    n.end = ln[p - 1];
    return n;
  };
  const out = [];
  while (tk[p] !== 'end of the file') { const line = ln[p]; out.push(item(take(), line)); }
  return out;
}

/* ------------------------------------------------------------------ tree to bytes */
const LIMITS = { B: [0, 255], h: [-32768, 32767], H: [0, 65535] };
function pack(line, format, ...values) {
  const out = [];
  [...format].forEach((f, i) => {
    const v = values[i], [lo, hi] = LIMITS[f];
    if (!(v >= lo && v <= hi)) fail(line, `${v} is too ${v < lo ? 'small' : 'large'} a number here`);
    out.push(v & 255);
    if (f !== 'B') out.push((v >> 8) & 255);
  });
  return out;
}
const codes = s => Array.from(s, c => c.charCodeAt(0));

const ITEMS = 112, IN_ROW = 12, SCREENS = 16;       // what the radio has room for: elements of one screen, texts and icons in one row, screens

/* Returns { bytes, screens, sizes, sources, rules, notes }. screens[0] is used when no condition is met. rules = whether there is a "screens" block.
   notes = [line, text], things that are not wrong but may be a mistake. sources[screen][n] = where element n came from: a list of
   [first line, last line], the element itself first, then the views, ifs and areas around it. */
function compile(src) {
  const colors = new Map(), palette = [], settings = new Map(), fonts = new Map(), views = new Map(), funcs = new Map(), screens = new Map(), table = [], notes = [];
  let when = null;                                // the "screens" block
  for (const [k, ...c] of BUILTIN) { colors.set(k, palette.length); palette.push(rgb(...c)); }
  colors.set('GREY', colors.get('GRAY')); colors.set('DARK_GREY', colors.get('DARK_GRAY'));

  const one = (v, what, n) => v.length === 1 ? v[0] : fail(n, `cannot read "${what}"`);
  const num = (v, what, n) => { const s = v.join(''); return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : fail(n, `"${what}" must be a number`); };
  const int = (v, what, n) => Math.trunc(num(v, what, n));
  const allowed = (b, names, what) => { for (const [k, q] of b.props) if (!names.includes(k)) fail(q.line, `${what} has no property "${k}"`); };
  const need = (b, k, what, n) => b.props.has(k) ? b.props.get(k).v : fail(n, `${what} needs "${k}"`);
  const prop = (b, k, other) => b.props.has(k) ? b.props.get(k).v : other;

  for (const d of parse(src)) {
    const n = d.line, k = d.name, b = d.body;
    if (d.kind === 'screens') {
      if (when) fail(n, 'there can only be one "screens" block');
      if (k || d.value || d.arg) fail(n, '"screens" is followed by "{", then name: condition; for each screen');
      if (b.items.length) fail(b.items[0].line, 'in "screens", write the name of a screen, ":" and its condition');
      when = d;
      continue;
    }
    if (!['color', 'setting', 'font', 'view', 'screen'].includes(d.kind)) fail(n, `did not expect "${d.kind}"`);
    if (!k || !/^[A-Za-z_]\w*$/.test(k)) fail(n, `a ${d.kind} needs a name`);
    if (d.value && d.kind !== 'color') fail(n, `did not expect "=" after "${k}"`);
    if (d.kind === 'color' && d.value) {
      if (!/^#[0-9A-Fa-f]{6}$/.test(d.value.join(''))) fail(n, 'a colour is written like #FFB000');
      const v = parseInt(d.value[0].slice(1), 16);
      colors.set(k, palette.length); palette.push(rgb(v >> 16, (v >> 8) & 255, v & 255));
      if (palette.length > NOCOL) fail(n, 'there are too many colours');
    } else if (d.kind === 'color') funcs.set(k, d);
    else if (d.kind === 'setting') {
      if (Object.hasOwn(MOVED, k) && !b.props.has('type') && prop(b, 'default', [''])[0][0] === '#') fail(n, `"${k}" is no longer a setting of every layout: each meter has its own now. Write color MINE = ${b.props.get('default').v[0]}; and in the meter ${MOVED[k]}: MINE;`);
      if (Object.hasOwn(MOVED, k) && !b.props.has('type')) fail(n, `"${k}" is no longer a setting of every layout: each meter has its own now, such as meter { ${MOVED[k]}: ${prop(b, 'default', [SEGMENTS[k] ? SEGMENTS[k][0] : SHADES[MOVED[k]]]).join('')}; }`);
      allowed(b, PROPS.setting, 'a setting');
      const ty = one(need(b, 'type', 'a setting', n), 'type', n), df = need(b, 'default', 'a setting', n);
      const S = { label: one(need(b, 'label', 'a setting', n), 'label', n).replace(/^"+|"+$/g, ''), line: n };
      if (ty === 'switch') {
        if (!OFFON.includes(df[0])) fail(n, 'the default must be on or off');
        Object.assign(S, { kind: 0, choices: OFFON, default: OFFON.indexOf(df[0]) });
      } else if (ty === 'choice') {
        const v = need(b, 'values', 'a choice', n).filter(x => x !== ',');
        if (!v.includes(df[0])) fail(n, 'the default is not one of the values');
        Object.assign(S, { kind: 1, choices: v, default: v.indexOf(df[0]) });
      } else if (ty === 'number') {
        const raw = [...['default', 'min', 'max'].map(q => need(b, q, 'a number setting', n)), prop(b, 'step', ['1'])];
        const scale = raw.flat().some(x => x.includes('.')) ? 10 : 1, v = raw.map(q => round(num(q, 'default, min, max, step', n) * scale));
        if (!(v[1] <= v[0] && v[0] <= v[2])) fail(n, 'the default is outside the limits');
        Object.assign(S, { kind: 2, scale, default: v[0], lo: v[1], hi: v[2], step: v[3] });
      } else if (ty === 'color') Object.assign(S, { kind: 3, default: df[0] });
      else fail(n, `no setting type "${ty}"`);
      settings.set(k, S);
      if (settings.size > 32) fail(n, 'a layout can have at most 32 settings');
    } else ({ font: fonts, view: views, screen: screens })[d.kind].set(k, d);
  }
  if (!screens.size) fail(1, 'the layout needs a screen, such as: screen main { }');

  if (screens.size > SCREENS) fail([...screens.values()][SCREENS].line, `a layout can have at most ${SCREENS} screens`);
  if (when) {
    const listed = when.body.props;
    if (!screens.has('main')) fail(when.line, 'a layout with a "screens" block needs a "screen main", which is used when no condition is met');
    for (const [k, q] of listed) {
      if (k === 'main') fail(q.line, '"main" needs no condition: it is used when no other condition is met');
      if (!screens.has(k)) fail(q.line, `there is no "screen ${k}"`);
    }
    for (const [k, d] of screens) if (k !== 'main' && !listed.has(k)) fail(d.line, `"${k}" is never used: give it a condition in "screens"`);
  }
  const order = [...screens.keys()].sort((a, b) => (b === 'main') - (a === 'main'));       // the one to fall back on comes first
  if (!when) for (const k of order.slice(1)) notes.push([screens.get(k).line, `"${k}" is never used on the radio: give it a condition, such as screens { ${k}: radio.op_mode == scanning; }`]);

  const names = [...settings.keys()];
  const setting = x => x.startsWith('setting.') ? settings.get(x.slice(8)) : undefined;
  const gone = k => `"${k}" is no longer a setting of every layout: each meter has its own "${MOVED[k]}" now`;
  const ci = (x, n) => {
    if (colors.has(x)) return colors.get(x);
    const S = setting(x);
    if (!S && x.startsWith('setting.') && Object.hasOwn(MOVED, x.slice(8))) fail(n, gone(x.slice(8)));
    if (S) return S.kind === 3 ? 128 + names.indexOf(x.slice(8)) : fail(n, `"${x}" is not a colour`);
    return fail(n, `no colour "${x}"`);
  };
  const role = (x, vfo, n) => {
    if (x === 'vfo') return vfo || fail(n, '"vfo" only works inside an area or a view');
    return x && ROLES.includes(x) ? x : fail(n, `no such VFO "${x}"`);
  };
  const vid = (x, vfo, n) => {
    x = OLD[x] || x;
    if (GLOBALS.includes(x)) return GLOBALS.indexOf(x);
    const dot = x.lastIndexOf('.'), r = dot < 0 ? '' : x.slice(0, dot), f = x.slice(dot + 1);
    if (r === 'setting' && Object.hasOwn(MOVED, f) && !settings.has(f)) fail(n, gone(f));
    if (r === 'setting') return settings.has(f) ? 7 << 5 | names.indexOf(f) : fail(n, `no such setting "${f}"`);
    if (r && r !== 'radio') { const q = role(r, vfo, n); if (FIELDS.includes(f)) return ROLES.indexOf(q) << 5 | FIELDS.indexOf(f); }
    if (x === 'radio.step') fail(n, 'each VFO has its own tuning step: use "vfo.step", "active.step" or "a.step"');
    return fail(n, `no such value "${x}"`);
  };
  /* the right side of a comparison -> [number, 8 if it is itself a value] */
  const rhs = (x, name, vfo, n) => {
    name = OLD[name] || name;
    const f = name.split('.').pop();
    if (f === 'pttid_code' && !name.startsWith('setting.')) fail(n, '"pttid_code" can be shown but not compared: test "pttid" instead');
    let E = name.startsWith('setting.') ? undefined : ENUMS[f], scale = TENTHS.includes(f) ? 10 : f === 'step' ? 100 : 1;
    if (name.startsWith('setting.')) { vid(name, null, n); const S = settings.get(f); E = S.choices; scale = S.scale || 1; }
    if (x.startsWith('setting.')) {
      const i = vid(x, null, n), S = setting(x);
      return S.kind !== 2 || E || S.scale !== scale ? fail(n, `"${x}" cannot be compared with "${name}"`) : [i, 8];
    }
    if (E) return E.includes(x) ? [E.indexOf(x), 0] : fail(n, `"${name}" cannot be "${x}"`);
    return /^-?\d/.test(x) ? [round(parseFloat(x) * scale), 0] : fail(n, `"${name}" cannot be "${x}"`);
  };
  const isScramble = v => !v.startsWith('setting.') && v.endsWith('.scramble');
  /* a sum such as 90 - time.hour * 30 -> a list the radio works through with a small stack.
     1 = a whole number, 2 = thousandths (4 bytes), 3 = a value, 4 to 7 = + - * /, 8 = change the sign */
  const sum = (tk, vfo, n) => {
    let p = 0, high = 0, most = 0;
    const push = (...b) => { most = Math.max(most, ++high); return b; }, pull = b => { high--; return b; };
    const constant = (v, t) => {
      if (Number.isInteger(v) && v <= 32767) return push(1, ...pack(n, 'h', v));
      const k = round(v * 1000);
      return k < 2 ** 31 ? push(2, ...pack(n, 'HH', k & 65535, Math.floor(k / 65536))) : fail(n, `${t} is too large a number here`);
    };
    const value = t => {
      const name = OLD[t] || t, f = name.split('.').pop(), i = vid(name, vfo, n), S = setting(name);
      if (S ? S.kind !== 2 : i < 32 ? name === 'time' || name === 'radio.op_mode' : !NUMBERS.includes(f)) fail(n, `"${t}" is not a number, so it cannot be used in a sum`);
      const scale = S ? S.scale : TENTHS.includes(f) ? 10 : f === 'step' ? 100 : f.endsWith('_frequency') ? 1e6 : 1, b = push(3, i);
      return scale === 1 ? b : [...b, ...constant(scale, t), ...pull([7])];             // in the units it is shown in
    };
    const one = () => {
      const t = tk[p++];
      if (t === '-') return [...one(), 8];
      if (t === '(') { const e = both(); return tk[p++] === ')' ? e : fail(n, 'expected ")"'); }
      if (t === undefined || '+*/)'.includes(t)) fail(n, 'the sum is not complete');
      return /^\d/.test(t) ? constant(parseFloat(t), t) : value(t);
    };
    const times = () => { let e = one(); while (tk[p] === '*' || tk[p] === '/') { const o = tk[p++] === '*' ? 6 : 7; e = [...e, ...one(), ...pull([o])]; } return e; };
    const both = () => { let e = times(); while (tk[p] === '+' || tk[p] === '-') { const o = tk[p++] === '+' ? 4 : 5; e = [...e, ...times(), ...pull([o])]; } return e; };
    const e = both();
    if (tk[p] !== undefined) fail(n, `did not expect "${tk[p]}" in a sum`);
    if (most > 8 || e.length > 200) fail(n, 'this sum is too long');
    return e;
  };
  /* a condition -> a list the radio works through with a small stack */
  const cond = (tk, vfo, n) => {
    let p = 0;
    const unary = () => {
      if (tk[p] === '!') { p++; return [...unary(), NOT]; }
      if (tk[p] === '(') { p++; const e = either(); return tk[p++] === ')' ? e : fail(n, 'expected ")"'); }
      const v = tk[p++];
      if (v === undefined) fail(n, 'the condition is not complete');
      if (v.startsWith('setting.') && !OPS.includes(tk[p])) {
        const i = vid(v, null, n);
        return setting(v).kind === 0 ? pack(n, 'BBH', 0, i, 1) : fail(n, `"${v}" is not an on/off setting`);
      }
      if (ENUMS[v.split('.').pop()] === OFFON && !OPS.includes(tk[p]) && tk[p] !== '=') return pack(n, 'BBH', isScramble(v) ? 1 : 0, vid(v, vfo, n), isScramble(v) ? 0 : 1);
      const op = tk[p++];
      let x = tk[p++];
      if (x === '-' && tk[p] !== undefined) x += tk[p++];
      if (op === '=') fail(n, 'use "==" to compare');
      if (x === undefined || !OPS.includes(op)) fail(n, `cannot read the condition "${tk.join(' ')}"`);
      if (isScramble(v)) {                               // kept in hundreds of Hz, 0 = off. "on" is anything but 0
        const hz = Number(x), way = OPS.indexOf(op), i = vid(v, vfo, n);
        if (OFFON.includes(x) && way < 2) return pack(n, 'BBh', x === 'on' ? 1 - way : way, i, 0);
        if (!/^\d+$/.test(x) || hz % 100 || hz > 9900) fail(n, `"${v}" cannot be "${x}": use on, off or a frequency in Hz such as 3300`);
        return pack(n, 'BBh', way, i, hz / 100);
      }
      const [k, ref] = rhs(x, v, vfo, n);
      return pack(n, 'BBh', OPS.indexOf(op) | ref, vid(v, vfo, n), k);
    };
    const both = () => { let e = unary(); while (tk[p] === '&&') { p++; e = [...e, ...unary(), AND]; } return e; };
    const either = () => { let e = both(); while (tk[p] === '||') { p++; e = [...e, ...both(), OR]; } return e; };
    const e = either();
    if (tk[p] !== undefined) fail(n, `did not expect "${tk[p]}"`);
    return e;
  };
  /* a colour, a colour function, or condition ? colour : colour -> [[test, colour], ...], otherwise */
  const colour = (tk, vfo, n) => {
    if (tk.includes('?')) {
      const i = tk.indexOf('?'), j = tk.indexOf(':');
      if (j < i) fail(n, 'a ":" is missing');
      const [c1, o1] = colour(tk.slice(i + 1, j), vfo, n);
      if (c1.length) fail(n, 'only a plain colour can go between "?" and ":"');
      const [c2, o2] = colour(tk.slice(j + 1), vfo, n);
      return [[[cond(tk.slice(0, i), vfo, n), o1], ...c2], o2];
    }
    if (tk.length === 4 && tk[1] === '(') {
      const f = funcs.get(tk[0]) || fail(n, `no colour function "${tk[0]}"`), who = role(tk[2], vfo, n), out = [];
      let df;
      for (const [s, q] of f.body.props) {
        const c = ci(one(q.v, s, q.line), q.line);
        if (s === 'default') df = c;
        else if (!STATES.includes(s)) fail(q.line, `no such state "${s}"`);
        else out.push([pack(n, 'BBH', 0, vid(who + '.state', null, n), STATES.indexOf(s)), c]);
      }
      return df === undefined ? fail(f.line, 'a colour function needs "default"') : [out, df];
    }
    return [[], ci(one(tk, 'color', n), n)];
  };
  /* -> style number, height in pixels, pixels above the baseline */
  const font = (b, n) => {
    const st = { height: 20, width: null, weight: 2 };
    if (b.props.has('font')) {
      const f = one(b.props.get('font').v, 'font', n), d = fonts.get(f) || fail(n, `no font "${f}"`);
      allowed(d.body, PROPS.font, 'a font');
      for (const [k, q] of d.body.props) st[k] = num(q.v, 'font_' + k, q.line);
    }
    for (const k in st) if (b.props.has('font_' + k)) st[k] = num(b.props.get('font_' + k).v, 'font_' + k, n);
    const h = st.height, w = st.width || h;
    if (!(h >= 4)) fail(n, 'the font height must be at least 4');
    const t = pack(n, 'HBB', Math.trunc(h * 16), round(w / h * 50), Math.trunc(st.weight * 8));
    let i = table.findIndex(q => q.every((v, j) => v === t[j]));
    if (i < 0) i = table.push(t) - 1;
    return [i, Math.trunc(.969 * h + st.weight + 2.999), Math.trunc(1.5 + .75 * Math.trunc(h * 16) / 16 + t[3] / 8)];
  };
  /* the width of a text, and what happens if it does not fit: 0 dropped, 1 narrowed, 2 + speed * 4 scrolled */
  const region = (b, ox, right, what, n, scroll = true) => {
    const w = b.props.has('width') ? int(b.props.get('width').v, 'width', n) : 0;
    let mode = 0;
    for (const k of ['scroll', 'narrow']) if (b.props.has(k) && !w) fail(n, `"${k}" needs a "width"`);
    if (prop(b, 'narrow', ['off'])[0] === 'on') mode = 1;
    const sc = prop(b, 'scroll', ['off']);
    if (sc[0] !== 'off') {
      if (!scroll) fail(n, `${what} cannot scroll`);
      if (mode) fail(n, 'choose "scroll" or "narrow", not both');
      const speed = sc[0] === 'on' ? 3 : int(sc, 'scroll', n);
      if (!(speed >= 1 && speed <= 20)) fail(n, '"scroll" is on, off or 1 to 20 characters a second');
      mode = 2 + speed * 4;
    }
    const x = ox + int(prop(b, 'x', ['0']), 'x', n);
    if (w && x < 0) fail(n, `${what} starts left of the screen`);
    if (w && x + w > right) fail(n, `${what} reaches ${x + w - right} pixels past the right edge of its area`);
    return [w, mode];
  };
  /* how far a text leans, in degrees */
  const italic = (b, n) => {
    const v = prop(b, 'italic', ['off']), a = v[0] === 'on' ? 12 : v[0] === 'off' ? 0 : int(v, 'italic', n);
    if (!(a >= 0 && a <= 30)) fail(n, '"italic" is on, off or 1 to 30 degrees');
    return a;
  };
  /* the height of a text, icon or row that owns more than its letters, 0 = no more, and where the letters go in it: 0 not said, 1 top, 2 middle, 3 bottom.
     h = what the letters need */
  const upright = (b, h, n) => {
    if (!b.props.has('height')) { if (b.props.has('valign')) fail(n, '"valign" needs a "height"'); return [0, 0]; }
    const t = int(b.props.get('height').v, 'height', n), a = prop(b, 'valign', [''])[0], i = ['', 'top', 'middle', 'bottom'].indexOf(a);
    if (i < 0) fail(n, '"valign" is top, middle or bottom');
    if (t < h) fail(n, `"height" must be at least ${h} here, which is what the letters need`);
    if (t > 240) fail(n, '"height" is more than the screen has');
    return [t, i];
  };
  const xy = (b, n, ...more) => [...['x', 'y'].map(k => int(prop(b, k, ['0']), k, n)), ...more.map(k => int(need(b, k, 'this', n), k, n))];
  /* the heights of a meter's segments, in hundredths of its height -> [how many, height, ...] repeated along the meter, or [255, first, last] */
  const graduation = (tk, n) => {
    if (tk[0] === '(' && tk[tk.length - 1] === ')') tk = tk.slice(1, -1);
    const wrong = () => fail(n, '"graduation" is a list such as 0.5, 0.5, 0.5, 1.0 or a range such as 0.2 to 1.0');
    const ramp = tk.includes('to'), out = [];
    if (tk.length % 2 === 0) wrong();
    tk.forEach((t, i) => {
      if (i % 2) { if (t !== (ramp ? 'to' : ',')) wrong(); return; }
      if (!/^\d+(\.\d+)?$/.test(t)) wrong();
      if (parseFloat(t) > 1) fail(n, 'a height in "graduation" is 0 to 1, where 1 is the full height of the meter');
      out.push(round(parseFloat(t) * 100));
    });
    if (ramp && out.length !== 2) wrong();
    if (out.length > 32) fail(n, '"graduation" can list at most 32 heights');
    if (!out.some(v => v)) fail(n, '"graduation" needs a height above 0');
    return [ramp ? 255 : out.length, ...out];
  };
  /* the width of a meter's segments or their gap -> pixels, or 128 + the number of a setting */
  const segment = (b, k, n) => {
    const [other, lo, hi] = SEGMENTS[k];
    if (!b.props.has(k)) return other;
    const { v, line } = b.props.get(k), S = v.length === 1 ? setting(v[0]) : undefined;
    if (S) {
      if (S.kind !== 2 || S.scale !== 1 || S.lo < lo || S.hi > hi) fail(line, `for "${k}", "${v[0]}" must be a number setting of whole numbers from ${lo} to ${hi}`);
      return 128 | names.indexOf(v[0].slice(8));
    }
    if (v.length === 1 && v[0].startsWith('setting.')) vid(v[0], null, line);      // says what is wrong with it
    const x = num(v, k, line);
    return Number.isInteger(x) && lo <= x && x <= hi ? x : fail(line, `"${k}" is a whole number from ${lo} to ${hi}`);
  };
  const align = (b, n) => { const i = ['left', 'center', 'right'].indexOf(prop(b, 'align', ['left'])[0]); return i < 0 ? fail(n, '"align" is left, center or right') : i; };
  const inside = (x, y, w, h, what, n) => { if (w < 1 || h < 1 || x < 0 || y < 0 || x + w > 320 || y + h > 240) fail(n, `the ${what} is partly off the screen`); };

  let used;                                      // elements in the current screen, as the radio counts them
  let places;                                   // the current screen's sources
  /* area = [bottom, right] in screen pixels, or null inside a row. around = source lines of what this is in */
  const walk = (b, ox, oy, vfo, area, around, depth = 0) => {
    if (depth > 8) fail(b.items[0] ? b.items[0].line : 1, 'views are nested too deeply');
    let out = [];
    for (const d of b.items) {
      const n = d.line, q = d.body, here = [[d.line, d.end], ...around];
      if (d.kind === 'if') {
        d.arms.forEach(([c, body], i) => {
          for (const [k, v] of body.props) fail(v.line, `"${k}" cannot be set inside an if`);
          const ex = c ? cond(c, vfo, n) : [], sub = walk(body, ox, oy, vfo, area, here, depth);
          out = out.concat(pack(n, 'BBH', 4 + ex.length, 4 | (i > 0) << 4, sub.length), ex, sub);
        });
        continue;
      }
      if (d.kind === 'area') {
        allowed(q, PROPS.area, 'an area');
        const r = role(d.arg || '', vfo, n), [x, y, w, h] = xy(q, n, 'width', 'height');
        inside(x + ox, y + oy, w, h, 'area', n);
        const sub = walk(q, x + ox, y + oy, r, [y + oy + h, x + ox + w], here, depth);
        out = out.concat(pack(n, 'BBBhBhBH', 11, 3, ROLES.indexOf(r), x + ox, y + oy, w, h, sub.length), sub);
        continue;
      }
      if (views.has(d.kind)) {
        allowed(q, PROPS.view, 'a view');
        const v = views.get(d.kind), [x, y] = xy(q, n);
        if (v.body.props.size) fail(v.line, 'a view has no properties of its own');
        if (v.arg && !d.arg) fail(n, `"${d.kind}" needs a VFO, such as ${d.kind}(vfo)`);
        out = out.concat(walk(v.body, ox + x, oy + y, d.arg ? role(d.arg, vfo, n) : vfo, area, [[v.line, v.end], ...here], depth + 1));
        continue;
      }
      if (d.kind === 'row') {
        allowed(q, PROPS.row, 'a row');
        const [wd, mode] = region(q, ox, area[1], 'a row', n, false), [x, y] = xy(q, n), al = align(q, n);
        if (!q.items.length) fail(n, 'a row needs texts or icons inside it');
        let up = 0, down = 0, tall = 0;             // above and below the shared baseline, and the tallest text with a height
        for (const t of q.items) {
          if (t.kind !== 'text' && t.kind !== 'icon') fail(t.line, 'a row can only hold texts and icons');
          for (const [k, v] of t.body.props) if (PROPS.row.includes(k) && k !== 'height' && k !== 'valign') fail(v.line, `"${k}" belongs to the row, not to what is in it`);
          const [, h, base] = font(t.body, n);
          const [t_, va] = upright(t.body, h, t.line);
          tall = Math.max(tall, t_);
          if (va < 2 && !(va && t_)) { up = Math.max(up, base); down = Math.max(down, h - base); }
        }
        const line = Math.max(up + down, tall), [ht, va] = upright(q, line, n), over = oy + y + Math.max(line, ht) - area[0];
        if (over > 0) fail(n, `the row reaches ${over} pixels below its area`);
        if (q.items.length > IN_ROW) fail(n, `a row can hold at most ${IN_ROW} texts and icons`);
        used++;
        const keep = places; places = [];
        const sub = walk(q, 0, 0, vfo, null, here, depth);
        places = keep; places.push(here);
        out = out.concat(pack(n, 'BBhBBHBH', ht ? 12 : 11, 5, ox + x, oy + y, al | va << 2, wd, mode, sub.length), ht ? [ht] : [], sub);
        continue;
      }
      if (!['text', 'icon', 'box', 'circle', 'line', 'bar', 'meter'].includes(d.kind)) fail(n, `no element or view "${d.kind}"`);
      if (q.items.length) fail(q.items[0].line, `did not expect "${q.items[0].kind}" inside "${d.kind}"`);
      let [conds, col] = colour(prop(q, 'color', ['WHITE']), vfo, n), nf = 0, rec, lean = 0;
      if (d.kind === 'text') {
        allowed(q, PROPS.text, 'text');
        const v = prop(q, 'value', []);
        if ((q.props.has('from') || q.props.has('to')) && !v.some(t => t.endsWith('_frequency_part'))) fail(n, '"from" and "to" only go with a frequency part');
        const [x, y] = xy(q, n), al = align(q, n), [fi, h] = font(q, n), dec = q.props.has('decimals') ? int(q.props.get('decimals').v, 'decimals', n) : 255;
        const [wd, mode] = region(q, ox, area ? area[1] : 320, 'the text', n);
        const [ht, va] = upright(q, h, n), low = oy + y + Math.max(h, ht) - (area ? area[0] : 0);
        if (area && low > 0) fail(n, `the text reaches ${low} pixels below its area`);
        need(q, 'value', 'text', n);
        lean = italic(q, n);
        const tb = [];
        for (let i = 0; ;) {
          const t = v[i];
          if (t === undefined || t === '+') fail(n, 'something is missing beside "+"');
          if (t.endsWith('_frequency_part')) {
            if (!q.props.has('from')) fail(n, `"${t}" needs "from", the first decimal place to show`);
            const lo = int(q.props.get('from').v, 'from', n), hi = int(prop(q, 'to', ['5']), 'to', n);
            if (!(0 <= lo && lo <= hi && hi <= 5)) fail(n, '"from" and "to" are 0 (the MHz) to 5 (the last decimal place)');
            tb.push(1, vid(t.slice(0, -5), vfo, n), 128 + lo * 8 + hi);
          } else if (t[0] === '"') tb.push(...codes(bytesOf(t.slice(1, -1))));
          else tb.push(1, vid(t, vfo, n), dec);
          if (++i === v.length) break;
          if (v[i++] !== '+') fail(n, 'join texts with "+"');
        }
        nf = ht; rec = [...pack(n, 'hBBBBHBB', ox + x, oy + y, al | va << 2 | (lean & 15) << 4, fi, col, wd, mode, tb.length), ...tb];
      } else if (d.kind === 'icon') {
        allowed(q, PROPS.icon, 'an icon');
        const [x, y] = xy(q, n), al = align(q, n), [fi, h] = font(q, n), v = one(need(q, 'value', 'an icon', n), 'value', n), k = ICONS.indexOf(v === 'no_transmit' ? 'power_0' : v);
        const [ht, va] = upright(q, h, n), low = oy + y + Math.max(h, ht) - (area ? area[0] : 0);
        if (area && low > 0) fail(n, `the icon reaches ${low} pixels below its area`);
        if (k < 0 && !ICON_OF[v.split('.')[1]]) fail(n, `no icon "${v}"`);
        nf = ht; rec = [...pack(n, 'hBBBBHBB', ox + x, oy + y, al | va << 2, fi, col, 0, 0, 2), ...(k >= 0 ? [3, k] : [2, vid(v, vfo, n)])];
      } else if (d.kind === 'bar') {
        allowed(q, PROPS.bar, 'a bar');
        const [x, y, w, h, lo, hi] = xy(q, n, 'width', 'height', 'min', 'max');
        inside(ox + x, oy + y, w, h, 'bar', n);
        if (lo >= hi) fail(n, '"min" must be smaller than "max"');
        rec = pack(n, 'hBhBBhhBB', ox + x, oy + y, w, h, vid(one(need(q, 'value', 'a bar', n), 'value', n), vfo, n), lo, hi, col, ci(one(prop(q, 'background', ['BLACK']), 'background', n), n));
      } else if (d.kind === 'meter') {
        allowed(q, PROPS.meter, 'a meter');
        const [x, y, w, h, lo, hi] = xy(q, n, 'width', 'height', 'min', 'max');
        inside(ox + x, oy + y, w, h, 'meter', n);
        if (lo >= hi) fail(n, '"min" must be smaller than "max"');
        const shades = Object.keys(SHADES).map(k => q.props.has(k) ? colour(q.props.get(k).v, vfo, q.props.get(k).line) : [[], BUILTIN.findIndex(c => c[0] === SHADES[k])]);
        conds = shades.flatMap(c => c[0]);
        rec = pack(n, 'hBhBBhhBBBBBBBBBB', ox + x, oy + y, w, h, vid(one(need(q, 'value', 'a meter', n), 'value', n), vfo, n), lo, hi, segment(q, 'segment_width', n), segment(q, 'segment_gap', n), ...shades.map(c => c[1]), ...shades.map(c => c[0].length));
        rec.push(...(q.props.has('graduation') ? graduation(q.props.get('graduation').v, q.props.get('graduation').line) : [0]));
      } else if (d.kind === 'line') {
        allowed(q, PROPS.line, 'a line');
        const turns = q.props.has('length') || q.props.has('angle');
        if (turns && (q.props.has('x2') || q.props.has('y2'))) fail(n, 'a line takes "x2" and "y2", or "length" and "angle", not both');
        if (!turns && !q.props.has('x2') && !q.props.has('y2')) fail(n, 'a line needs "x2" and "y2", or "length" and "angle"');
        const [x, y, x2, y2] = turns ? xy(q, n) : xy(q, n, 'x2', 'y2'), lw = int(prop(q, 'line_width', ['1']), 'line_width', n);
        need(q, 'color', 'a line', n);
        for (const [a, b] of turns ? [[ox + x, oy + y]] : [[ox + x, oy + y], [ox + x2, oy + y2]]) if (a < 0 || b < 0 || a > 319 || b > 239) fail(n, turns ? 'the line starts off the screen' : 'the line starts or ends off the screen');
        if (!turns && x === x2 && y === y2) fail(n, 'the line starts and ends at the same point');
        if (!turns && q.props.has('start')) fail(n, '"start" only goes with "length" and "angle"');
        if (!(lw >= 1 && lw <= 50)) fail(n, '"line_width" of a line is 1 to 50');
        if (turns) {
          const len = int(need(q, 'length', 'a line with an angle', n), 'length', n), a = need(q, 'angle', 'a line with a length', n), ex = sum(a, vfo, q.props.get('angle').line);
          if (!(len >= 1 && len <= 400)) fail(n, '"length" of a line is 1 to 400');
          const from = int(prop(q, 'start', ['0']), 'start', n);
          if (!(from >= 0 && from <= 400)) fail(n, '"start" of a line is 0 to 400');
          rec = [...pack(n, 'hBHHBBB', ox + x, oy + y, len, from, lw, col, ex.length), ...ex]; nf = 1;
        } else rec = pack(n, 'hBhBBB', ox + x, oy + y, ox + x2, oy + y2, lw, col);
      } else {
        let x, y, w, h, co;
        if (d.kind === 'box') {
          allowed(q, PROPS.box, 'a box');
          [x, y, w, h] = xy(q, n, 'width', 'height'); co = int(prop(q, 'corner', ['0']), 'corner', n);
          if (co * 2 > Math.min(w, h)) fail(n, '"corner" can be at most half the width or height');
        } else {
          allowed(q, PROPS.circle, 'a circle');
          [x, y, co] = xy(q, n, 'radius'); x -= co; y -= co; w = h = 2 * co + 1; co = 255;
        }
        const has = k => q.props.has(k);
        if (!has('fill') && !has('outline')) fail(n, `a ${d.kind} needs "fill", "outline" or both`);
        x += ox; y += oy;
        inside(x, y, w, h, d.kind, n);
        const lw = has('outline') ? int(prop(q, 'line_width', ['1']), 'line_width', n) : 0;
        if (lw * 2 > Math.min(w, h)) fail(n, '"line_width" is too large');
        const [c1, f1] = has('fill') ? colour(q.props.get('fill').v, vfo, n) : [[], NOCOL], [c2, f2] = has('outline') ? colour(q.props.get('outline').v, vfo, n) : [[], NOCOL];
        conds = [...c1, ...c2]; nf = c1.length;
        rec = pack(n, 'hBhBBBBB', x, y, w, h, co, lw, f1, f2);
      }
      const c = conds.flatMap(([e, k]) => [e.length, k, ...e]), size = rec.length + c.length + 4;
      if (size > 255) fail(n, 'this element is too long');
      out = out.concat([size, { text: 0, icon: 0, box: 1, circle: 1, bar: 2, meter: 6, line: 7 }[d.kind] | lean & 16, conds.length, nf], rec, c);
      places.push(here); used++;
    }
    return out;
  };

  const scr = [], sources = [], sizes = {};
  for (const k of order) {
    const d = screens.get(k);
    for (const [p, q] of d.body.props) fail(q.line, `a screen has no property "${p}"`);
    places = []; used = 0;
    const b = walk(d.body, 0, 0, null, [240, 320], [[d.line, d.end]]);
    if (used > ITEMS) fail(d.line, `"${k}" has ${used} elements, and the radio has room for ${ITEMS} on one screen`);
    scr.push(b); sources.push(places); sizes[k] = b.length;
  }
  const z = t => [...codes(bytesOf(t)), 0], own = BUILTIN.length;
  const shade = (c, n) => c[0] === '#' ? rgb(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))) : palette[ci(c, n)];
  let sb = [], dirs = [], off = 0;
  for (const [k, S] of settings) {
    sb = sb.concat(S.kind, z(k), z(S.label), pack(S.line, S.kind === 2 ? 'h' : 'H', S.kind === 3 ? shade(S.default, S.line) : S.default));
    if (S.kind === 1) sb = sb.concat(S.choices.length, ...S.choices.map(z));
    if (S.kind === 2) sb = sb.concat(pack(S.line, 'BhhH', S.scale, S.lo, S.hi, S.step));
  }
  if ([...settings.values()].some(S => S.kind === 3)) for (const [k, i] of colors) if (i >= own) sb = sb.concat(z(k));   // names of the layout's own colours, for the menu
  sizes.settings = sb.length;
  scr.forEach((b, i) => { dirs = dirs.concat(pack(1, 'BHH', i, off, b.length)); off += b.length; });
  let rules = [];                                  // the number of a screen, and its condition
  if (when) for (const [k, q] of when.body.props) { const e = cond(q.v, null, q.line); if (e.length > 255) fail(q.line, 'this condition is too long'); rules = rules.concat(order.indexOf(k), e.length, e); }
  sizes.screens = rules.length;
  if (rules.length) dirs = dirs.concat(pack(1, 'H', rules.length), rules);
  const bytes = Uint8Array.from([...codes('NUI1'), table.length, scr.length | (rules.length ? 128 : 0), palette.length - own, settings.size, ...pack(1, 'H', sb.length), ...table.flat(),
    ...palette.slice(own).flatMap(c => [c & 255, c >> 8]), ...sb, ...dirs, ...scr.flat()]);
  return { bytes, screens: order, sizes, sources, rules: rules.length > 0, notes };
}

/* ------------------------------------------------------------------ the radio's drawing code */
let C, text, fb;                                /* C = the WebAssembly functions, fb = 320 x 240 RGB565 pixels */
function start(wasm) {
  C = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
  text = new Uint8Array(C.memory.buffer, C.text_at(), 1024);
  fb = new Uint16Array(C.memory.buffer, C.fb_at(), 320 * 240);
  api.fb = fb;
}
const put = t => { const n = Math.min(t.length, 1023); for (let i = 0; i < n; i++) text[i] = t.charCodeAt(i); text[n] = 0; };
const use = st => C.style(st.size, st.aspect, st.weight, st.fore, st.back, st.icon ? 1 : 0, st.italic);
const width = (t, st) => { use(st); put(t); return C.width(); };
const drawText = (x, y, t, st, from) => { use(st); put(t); C.draw(x, y, from); };      // the letters from a number on. x = where the whole text begins
/* the number of the first letter that has to be drawn again when b takes the place of a */
const firstNew = (a, b, st) => {
  let n = 0;
  while (n < Math.min(a.length, b.length) && a[n] === b[n]) n++;
  if (n && n === b.length && st.italic && b[--n] === '\xB0' && n && b[n - 1] === '\xC2') n--;      // it is the last one now, with room after it that it leans into
  return n;
};

/* ------------------------------------------------------------------ bytes to screen */
/* R, the state of the radio: { time, voltage (in 0.1 V), tx_time, 'radio.squelch', 'time.hour' (0 to 23), 'time.minute', 'time.second', enabled: 'abc', active: 'a',
   'radio.op_mode': 0 normal, 1 scanning, 2 transmit, 'radio.signal_level', 'radio.smeter', 'radio.dbm': what the receiver hears now, whichever VFO it is on,
  
   vfos: { a: { a value for each field } ... }, set: [the value of each layout setting] } */
function who(R, r) {
  const on = [...'abc'].filter(v => R.enabled.includes(v));
  if (r < 4) return on.includes(ROLES[r]) ? ROLES[r] : null;
  return [R.active, ...on.filter(v => v !== R.active)][r - 4] || null;
}
function get(R, i) {
  const r = i >> 5, f = i & 31;
  if (r === 7) return R.set[f];
  if (r === 0) return GLOBALS[f] === 'vfo_count' ? R.enabled.length : R[GLOBALS[f]];
  const v = who(R, r);
  if (!v) return null;
  return FIELDS[f] === 'letter' ? v.toUpperCase() : R.vfos[v][FIELDS[f]];
}

/* the colour t / of of the way from a to b, both RGB565 */
function blend(a, b, t, of) {
  if (!of) return a;
  const part = (s, m) => { const p = a >> s & m, q = b >> s & m; return p + Math.floor((2 * (q - p) * t + of) / (2 * of)) << s; };
  return part(11, 31) | part(5, 63) | part(0, 31);
}

const hit = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];     // two rectangles

class Screen {
  constructor(bytes, index) {
    this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const [ns, many, npal, nset] = bytes.slice(4, 8), nsb = this.u16(8), nsc = many & 127;
    let p = 10;
    this.styles = Array.from({ length: ns }, (_, i) => ({ size: this.u16(p + i * 4) / 16, aspect: bytes[p + i * 4 + 2] / 50, weight: bytes[p + i * 4 + 3] / 8 })); p += ns * 4;
    this.pal = [...BUILTIN.map(c => rgb(...c.slice(1))), ...Array.from({ length: npal }, (_, i) => this.u16(p + i * 2))]; p += npal * 2;
    this.readSettings(p, nset, npal, p + nsb); p += nsb;
    const o = this.u16(p + index * 5 + 1), len = this.u16(p + index * 5 + 3);
    p += nsc * 5;
    this.rules = [];                              // [number of a screen, its condition]: the first that is true decides, else it is screen 0
    if (many & 128) { const end = p + 2 + this.u16(p); p += 2; while (p < end) { this.rules.push([bytes[p], bytes.slice(p + 2, p + 2 + bytes[p + 1])]); p += 2 + bytes[p + 1]; } }
    p += o;
    this.items = []; this.first = true; this.seen = new Map(); this.warn = new Map();
    this.tree = this.load(p, p + len);
    this.items.forEach((it, i) => { it.no = i; });
    this.watch = [...new Set(this.items.flatMap(i => [...i.deps]))];
  }
  /* the number of the screen that belongs to the present state of the radio */
  which(R) { const r = this.rules.find(([, ex]) => this.test(ex, R)); return r ? r[0] : 0; }
  u16(p) { return this.v.getUint16(p, true); }
  i16(p) { return this.v.getInt16(p, true); }
  readSettings(p, n, npal, end) {
    const b = this.b, z = () => { let e = p; while (b[e]) e++; const t = new TextDecoder().decode(b.slice(p, e)); p = e + 1; return t; };
    this.settings = [];
    for (let i = 0; i < n; i++) {
      const S = { kind: b[p++], id: z(), label: z(), default: this.u16(p) }; p += 2;
      if (S.kind === 0) S.choices = ['Off', 'On'];
      if (S.kind === 1) { const c = b[p++]; S.choices = Array.from({ length: c }, z); }
      if (S.kind === 2) { S.default = S.default << 16 >> 16; S.scale = b[p]; S.lo = this.i16(p + 1); S.hi = this.i16(p + 3); S.step = this.u16(p + 5); p += 7; }
      this.settings.push(S);
    }
    this.colorNames = [...BUILTIN.map(c => c[0]), ...(p < end ? Array.from({ length: npal }, z) : [])];
  }
  load(p, end) {
    const b = this.b, out = [];
    while (p < end) {
      const at = p, len = b[p], it = { k: b[p + 1] & 15 }; p += len; out.push(it);
      if (it.k === 3) { it.role = b[at + 2]; const n = this.u16(at + 9); it.sub = this.load(p, p + n); p += n; continue; }
      if (it.k === 4) { const n = this.u16(at + 2); it.ex = b.slice(at + 4, at + len); it.more = b[at + 1] >> 4; it.sub = this.load(p, p + n); p += n; continue; }
      it.last = null;
      if (it.k === 5) {
        Object.assign(it, { x: this.i16(at + 2), y: b[at + 4], al: b[at + 5] & 3, va: b[at + 5] >> 2, h: len > 11 ? b[at + 11] : 0, w: this.u16(at + 6), mode: b[at + 8] });
        const n = this.u16(at + 9), keep = this.items; this.items = []; this.load(p, p + n); it.runs = this.items; this.items = keep; p += n;
        it.deps = new Set(it.runs.flatMap(q => [...q.deps])); this.items.push(it); continue;
      }
      it.nc = b[at + 2]; it.nf = b[at + 3]; it.conds = []; it.deps = new Set();
      let q = at + 4, cols;
      if (it.k === 0) {
        Object.assign(it, { x: this.i16(q), y: b[q + 2], al: b[q + 3] & 3, va: b[q + 3] >> 2 & 3, lean: b[q + 3] >> 4 | b[at + 1] & 16, h: it.nf, si: b[q + 4], col: b[q + 5], w: this.u16(q + 6), mode: b[q + 8], tok: [], sc: null });
        const stop = q + 10 + b[q + 9]; q += 10; cols = [it.col];
        if (q < stop && (b[q] === 2 || b[q] === 3)) { it.icon = [b[q], b[q + 1]]; if (b[q] === 2) it.deps.add(b[q + 1]); q = stop; }
        while (q < stop) if (b[q] === 1) { it.tok.push([b[q + 1], b[q + 2]]); it.deps.add(b[q + 1]); q += 3; } else it.tok.push(String.fromCharCode(b[q++]));
      } else if (it.k === 1) {
        it.box = [this.i16(q), b[q + 2], this.i16(q + 3), b[q + 5]]; it.corner = b[q + 6]; it.line = b[q + 7]; it.fill = b[q + 8]; it.outline = b[q + 9];
        cols = [it.fill, it.outline].filter(c => c !== NOCOL); q += 10;
      } else if (it.k === 7) {
        const at = [this.i16(q), b[q + 2]], far = this.i16(q + 3);
        if (it.nf) {                              // it has an angle: its other end comes later, from aim()
          it.at = at; it.len = far; it.start = this.u16(q + 5); it.w = b[q + 7]; it.col = b[q + 8]; it.turn = b.slice(q + 10, q + 10 + b[q + 9]); q += 10 + it.turn.length; it.pts = null;
          for (let j = 0; j < it.turn.length; j += [0, 3, 5, 2, 1, 1, 1, 1, 1][it.turn[j]]) if (it.turn[j] === 3) it.deps.add(it.turn[j + 1]);
        } else { it.w = b[q + 6]; it.col = b[q + 7]; this.place(it, [...at, far, b[q + 5]]); q += 8; }
        cols = [it.col];
      } else if (it.k === 6) {
        it.box = [this.i16(q), b[q + 2], this.i16(q + 3), b[q + 5]]; it.value = b[q + 6]; it.lo = this.i16(q + 7); it.hi = this.i16(q + 9);
        it.deps.add(it.value); it.shades = [...b.slice(q + 13, q + 17)]; it.each = b.slice(q + 17, q + 21); cols = [...it.shades];
        it.seg = [b[q + 11], b[q + 12]]; for (const s of it.seg) if (s & 128) it.deps.add(7 << 5 | s & 127);
        const g = b[q + 21], more = g === 255 ? 2 : g; it.ramp = g === 255; it.high = b.slice(q + 22, q + 22 + more); q += 22 + more;
      } else {
        it.box = [this.i16(q), b[q + 2], this.i16(q + 3), b[q + 5]]; it.value = b[q + 6]; it.lo = this.i16(q + 7); it.hi = this.i16(q + 9); it.col = b[q + 11]; it.back = b[q + 12];
        it.deps.add(it.value); cols = [it.col, it.back]; q += 13;
      }
      for (let i = 0; i < it.nc; i++) {
        const ex = b.slice(q + 2, q + 2 + b[q]); it.conds.push([ex, b[q + 1]]); cols.push(b[q + 1]); q += 2 + b[q];
        for (let j = 0; j < ex.length;) if (ex[j] < AND) { it.deps.add(ex[j + 1]); if (ex[j] & 8) it.deps.add(ex[j + 2]); j += 4; } else j++;
      }
      for (const c of cols) if (c & 128) it.deps.add(7 << 5 | c & 127);
      this.items.push(it);
    }
    return out;
  }
  place(it, pts) {
    const [x1, y1, x2, y2] = it.pts = pts, m = (it.w >> 1) + 1;              // the box holds everything the line can touch
    it.box = [Math.min(x1, x2) - m, Math.min(y1, y2) - m, Math.abs(x2 - x1) + 2 * m + 1, Math.abs(y2 - y1) + 2 * m + 1];
  }
  sum(ex, R) {
    const st = [], b = ex;
    for (let p = 0; p < b.length;) {
      const o = b[p++];
      if (o === 1) { st.push((b[p] | b[p + 1] << 8) << 16 >> 16); p += 2; }
      else if (o === 2) { st.push((b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) / 1000); p += 4; }
      else if (o === 3) st.push(Number(get(R, b[p++])) || 0);
      else if (o === 8) st.push(-st.pop());
      else { const y = st.pop(), x = st.pop(); st.push(o === 4 ? x + y : o === 5 ? x - y : o === 6 ? x * y : y ? x / y : 0); }     // dividing by 0 gives 0
    }
    return st[0];
  }
  /* both ends of a line with an angle: degrees, 0 = to the right, counting anticlockwise, any size. Worked out to a tenth of a degree */
  aim(it, R) {
    const t = Math.floor(this.sum(it.turn, R) * 10 + .5) % 3600, a = (t < 0 ? t + 3600 : t) * Math.PI / 1800, [x, y] = it.at;
    return [it.start, it.start + it.len].flatMap(d => [x + Math.floor(d * Math.cos(a) + .501), y - Math.floor(d * Math.sin(a) + .501)]);
  }
  test(ex, R) {
    const st = [];
    for (let p = 0; p < ex.length;) {
      if (ex[p] === NOT) { st.push(!st.pop()); p++; }
      else if (ex[p] >= AND) { const b = st.pop(), a = st.pop(); st.push(ex[p] === AND ? a && b : a || b); p++; }
      else {
        const x = get(R, ex[p + 1]); let k = (ex[p + 2] | ex[p + 3] << 8) << 16 >> 16;
        if (ex[p] & 8) k = get(R, k);
        st.push(x !== null && [x === k, x !== k, x < k, x > k, x <= k, x >= k][ex[p] & 7]); p += 4;
      }
    }
    return st.length ? st[0] : true;
  }
  /* mark every item shown or not: areas without a VFO and branches not taken are off */
  mark(nodes, R, on) {
    let taken = false;
    for (const t of nodes) {
      if (t.k === 3) this.mark(t.sub, R, on && who(R, t.role) !== null);
      else if (t.k === 4) { if (!t.more) taken = false; const ok = on && !taken && this.test(t.ex, R); taken = taken || ok; this.mark(t.sub, R, ok); }
      else t.on = on;
    }
  }
  color(c, R) { return c & 128 ? R.set[c & 127] : this.pal[c]; }
  pick(it, c, R, from = 0, to = 99) { for (const [ex, q] of it.conds.slice(from, to)) if (this.test(ex, R)) return this.color(q, R); return this.color(c, R); }
  /* the colour beneath a point: the last filled shape before this item that covers it */
  under(it, x, y) {
    let c = 0;
    for (const q of this.items) {
      if (q === it) break;
      if (q.k === 1 && q.on && q.last && q.last[0] !== null && q.box[0] <= x && x < q.box[0] + q.box[2] && q.box[1] <= y && y < q.box[1] + q.box[3]) c = q.last[0];
    }
    return c;
  }
  /* does a line touch a rectangle? Exact to about a pixel, so that a long slanted line does not count as its whole box */
  touches(it, r) {
    if (!hit(it.box, r)) return false;
    const [x1, y1, x2, y2] = it.pts, dx = x2 - x1, dy = y2 - y1, m = it.w + 3;
    const side = [[r[0], r[1]], [r[0] + r[2] - 1, r[1]], [r[0], r[1] + r[3] - 1], [r[0] + r[2] - 1, r[1] + r[3] - 1]].map(([x, y]) => (x - x1) * dy - (y - y1) * dx);
    const lo = Math.min(...side), hi = Math.max(...side), near = Math.max(lo, -hi);      // more than 0: all on one side
    return near <= 0 || 4 * near * near <= m * m * (dx * dx + dy * dy);
  }
  /* does a rectangle lie well inside a box or circle, clear of its outline and round corners? */
  within(b, s) {
    const r = s.box, m = s.line + 1 + ((s.corner === 255 ? r[2] >> 1 : s.corner) * 75 >> 8);      // 75 / 256 = 1 - 1 / sqrt(2)
    return b[0] >= r[0] + m && b[1] >= r[1] + m && b[0] + b[2] <= r[0] + r[2] - m && b[1] + b[3] <= r[1] + r[3] - m;
  }
  /* q = what was drawn or cleared: a rectangle, or [line or outline, whether it was cleared]. Does the item have to go again? */
  spoiled(it, q) {
    if (q.length === 4) return it.k === 7 ? this.touches(it, q) : hit(this.rect(it), q);
    const [l, cleared] = q, r = this.rect(it);
    if (l.k === 1) return (it.k === 7 ? this.touches(it, l.box) : hit(r, l.box)) && !this.within(r, l);
    if (!this.touches(l, r) || it.k === 7 && !this.touches(it, l.box)) return false;
    return !(cleared && it.k === 1 && it.no < l.no && this.within(l.box, it));       // cleared in the colour of the shape beneath: nothing to do inside it
  }
  /* a box or circle as rectangles: round corners become strips a few rows high */
  parts(s) {
    const [x, y, w, h] = s.box, c = s.corner === 255 ? w : 2 * s.corner, out = [];         // c = twice the corner's radius
    if (!c) return [s.box];
    for (let i = 0; i < h; i++) {
      const j = 2 * Math.min(i, h - 1 - i) + 1, a = c - j, in_ = a > 0 ? c - Math.floor(Math.sqrt(c * c - a * a)) + 1 >> 1 : 0, o = out[out.length - 1];
      if (o && o[0] === x + in_) o[3]++; else out.push([x + in_, y + i, w - 2 * in_, 1]);
    }
    return out;
  }
  /* draw a line, or clear it with color = null. Its smooth edges need the colour beneath, so it is drawn once for each filled shape it crosses */
  stroke(it, color) {
    const all = [0, 0, 320, 240], flat = it.pts[0] === it.pts[2] || it.pts[1] === it.pts[3];
    if (flat && color !== null) { C.line(...it.pts, it.w, ...all, 0, color); return; }          // no smooth edges
    let on = [[all, 0]];
    for (const q of this.items) {
      if (q.no === it.no) break;
      if (q.k !== 1 || !q.on || !q.last || q.last[0] === null || !this.touches(it, q.box)) continue;
      if (this.within(it.box, q)) on = [[q.box, q.last[0]]];                 // all of it lies on this shape
      else for (const r of this.parts(q)) if (this.touches(it, r)) on.push([r, q.last[0]]);
    }
    for (const [r, back] of on) C.line(...it.pts, it.w, ...r, back, color === null ? back : color);
  }
  line(it, R) {
    const c = this.pick(it, it.col, R);
    if (it.last && it.last[0] === c) return false;
    this.stroke(it, c); it.last = [c];
    return true;
  }
  rect(it) { return it.k === 1 || it.k === 2 || it.k === 6 || it.k === 7 ? it.box : it.last.rect; }
  fill(x, y, w, h, c) { w = Math.min(x + w, 320) - Math.max(x, 0); x = Math.max(x, 0); h = Math.min(h, 240 - y); if (w > 0 && h > 0) C.fill(x, y, w, h, c); }

  /* Bring the picture up to date. now = milliseconds, for scrolling. Returns { items, pixels, ms }: what was redrawn, and the estimated time on the radio */
  draw(R, now = 0) {
    this.now = now; C.reset();
    if (this.first) { this.fill(0, 0, 320, 240, 0); this.first = false; }
    const changed = new Set(this.watch.filter(i => !this.seen.has(i) || this.seen.get(i) !== get(R, i)));
    for (const i of this.watch) this.seen.set(i, get(R, i));
    this.mark(this.tree, R, true);
    let items = 0;
    const dirty = [], drawn = [];                 // what needs everything on it again, and every place drawn or cleared, which only matters to lines
    for (const it of this.items) {                // lines that turned: clear them where they were
      if (!it.turn || !it.on) continue;
      const p = this.aim(it, R);
      if (it.pts && p.every((v, i) => v === it.pts[i])) continue;
      if (it.last) { const was = { ...it }; this.stroke(was, null); drawn.push(was.box); dirty.push([was, true]); it.last = null; }
      this.place(it, p);
    }
    const gone = this.items.filter(i => i.last && !i.on);
    for (const it of [...gone.filter(i => i.k !== 1), ...gone.filter(i => i.k === 1)]) {       // boxes last: they lie under the rest
      const q = this.rect(it);
      drawn.push(q);
      if (it.k === 7) { this.stroke(it, null); dirty.push([it, true]); it.last = null; continue; }
      this.fill(...q, it.k === 2 || it.k === 6 ? this.under(it, q[0], q[1]) : it.k === 1 ? 0 : it.last.back);
      if (it.k === 1) dirty.push(q);
      it.sc = null; it.last = null; this.warn.delete(it);
    }
    for (const it of this.items) {
      if (!it.on) continue;
      let old = null;                             // where a text was that starts again: it may be shorter now
      if (it.last && (dirty.some(q => this.spoiled(it, q)) || it.k === 7 && drawn.some(q => this.touches(it, q)))) { if (it.k % 5 === 0) { old = it.last.rect; it.was = it.last; } it.last = null; }
      if (!it.last || [...it.deps].some(d => changed.has(d)) || (it.sc && now >= it.sc.due)) {
        items++;
        if (it.last) drawn.push(this.rect(it));
        if (this[['text', 'shape', 'bar', , , 'row', 'meter', 'line'][it.k]](it, R)) dirty.push(it.k === 7 || it.fill === NOCOL ? [it, false] : it.box);         // a shape was drawn: what lies on it goes again
        if (old) {
          const [x, y, w, h] = old, r = it.last.rect, e = Math.max(r[0] + r[2], x), c = it.last.back;
          this.fill(x, y, Math.min(r[0] - x, w), h, c); this.fill(e, y, x + w - e, h, c); this.fill(x, y + r[3], w, h - r[3], c); drawn.push(old); it.was = null;
        }
        drawn.push(this.rect(it));
      }
    }
    const sent = C.counts(0), mixed = C.counts(1);
    return { items, pixels: sent + mixed, ms: (sent * .444 + mixed * .444 * 1.55) / 1000 };
  }
  shape(it, R) {
    const [x, y, w, h] = it.box, f = it.fill === NOCOL ? null : this.pick(it, it.fill, R, 0, it.nf), o = it.outline === NOCOL ? null : this.pick(it, it.outline, R, it.nf);
    if (it.last && it.last[0] === f && it.last[1] === o) return false;
    C.shape(x, y, w, h, it.corner === 255 ? w / 2 : it.corner, it.line, this.under(it, x + (w >> 1), y + (h >> 1)), f || 0, f !== null ? 1 : 0, o || 0);
    it.last = [f, o];
    return true;
  }
  bar(it, R) {
    const [x, y, w, h] = it.box, f = this.pick(it, it.col, R), bk = this.color(it.back, R), o = it.last, v = Number(get(R, it.value)) || 0;
    const n = Math.max(0, Math.min(w, Math.floor((v - it.lo) * w / (it.hi - it.lo))));
    if (!o || o[1] !== f || o[2] !== bk) { this.fill(x, y, n, h, f); this.fill(x + n, y, w - n, h, bk); }
    else if (n > o[0]) this.fill(x + o[0], y, n - o[0], h, f);
    else this.fill(x + n, y, o[0] - n, h, bk);
    it.last = [n, f, bk];
  }
  /* The height of segment i of n in pixels. They all stand on the meter's bottom edge */
  tall(it, i, n) {
    const h = it.box[3], g = it.high;
    if (!g.length) return h;
    const steps = it.ramp && n > 1 ? n - 1 : 1, v = !it.ramp ? g[i % g.length] : n > 1 ? g[0] * (steps - i) + g[1] * i : g[1];      // hundredths of the height, times steps
    return v ? Math.max(1, Math.floor((2 * h * v + 100 * steps) / (200 * steps))) : 0;
  }
  /* A signal meter: segments of one colour each, lit from the left, in a gradient of three colours over the whole width */
  meter(it, R) {
    let c = 0;
    const [left, middle, right, unlit] = it.shades.map((s, i) => this.pick(it, s, R, c, c += it.each[i]));
    const [x, y, w, h] = it.box, [sw, gap] = it.seg.map(s => s & 128 ? R.set[s & 127] : s), back = this.under(it, x, y), o = it.last;
    const seg = Math.min(sw, w), pitch = seg + gap, n = Math.floor((w + gap) / pitch), v = Number(get(R, it.value)) || 0;
    const lit = Math.max(0, Math.min(n, Math.floor((v - it.lo) * n / (it.hi - it.lo)))), look = [seg, gap, unlit, left, middle, right, back].join();
    const color = i => i >= lit ? unlit : 2 * i <= n - 1 ? blend(left, middle, 2 * i, n - 1) : blend(middle, right, 2 * i - (n - 1), n - 1);
    const all = !o || o.look !== look, from = all ? 0 : Math.min(lit, o.lit), to = all ? n : Math.max(lit, o.lit);
    for (let i = from; i < to; i++) {
      const t = this.tall(it, i, n);
      if (all) this.fill(x + i * pitch, y, seg, h - t, back);
      this.fill(x + i * pitch, y + h - t, seg, t, color(i));
    }
    if (all) {                                  // the gaps, and what is left over at the right
      if (gap) for (let i = 0; i < n - 1; i++) this.fill(x + i * pitch + seg, y, gap, h, back);
      const end = n * pitch - gap;
      this.fill(x + end, y, w - end, h, back);
    }
    it.last = { lit, look };
  }
  iconNumber([how, k], R) {
    if (how === 3) return k;
    const v = get(R, k), f = FIELDS[k & 31];
    return v === null ? 0 : ICONS.indexOf(ICON_OF[f][f.endsWith('_tone') ? (v ? v & 0x8000 ? 2 : 1 : 0) : f === 'scramble' ? +!!v : v]);
  }
  words(it, R) {
    if (it.icon) return String.fromCharCode(1 + this.iconNumber(it.icon, R));      // one character, which the drawing code takes as an icon
    let t = '';
    for (const k of it.tok) {
      if (typeof k === 'string') { t += k; continue; }
      const v = get(R, k[0]), d = k[1], name = (k[0] >> 5 === 7 ? '' : k[0] >> 5 ? FIELDS : GLOBALS)[k[0] & 31] || '';
      if (v === null) continue;
      if (name.endsWith('_frequency')) {        // Hz. Digits are cut off, never rounded, so that the pieces always add up
        const f = String(Math.floor(v % 1000000 / 10)).padStart(5, '0'), mhz = String(Math.floor(v / 1000000));
        const part = d !== 255 && d >= 128, lo = part ? (d - 128) >> 3 : 0, hi = part ? (d - 128) & 7 : Math.min(d, 5);
        t += lo ? f.slice(lo - 1, hi) : mhz + (hi ? '.' + f.slice(0, hi) : '');
      } else if (LABELS[name.replace('radio.', '')]) t += LABELS[name.replace('radio.', '')][v];
      else if (name.endsWith('_tone')) t += tone(v);
      else if (name === 'scramble') t += v ? v * 100 : 'Off';                   // kept in hundreds of Hz, shown in Hz
      else if (name === 'pttid_code') t += v.toString(16).toUpperCase().padStart(4, '0');
      else if (name === 'step') t += String(Number((v / 100).toFixed(2)));      // kept in 10 Hz, shown in kHz
      else if (TENTHS.includes(name)) t += d ? (v / 10).toFixed(1) : round(v / 10);
      else t += bytesOf(String(v));
    }
    return t;
  }
  style(it, aspect = 1) { const s = this.styles[it.si]; return { size: s.size, aspect: Math.fround(s.aspect * aspect), weight: s.weight, fore: 0, back: 0, icon: !!it.icon, italic: it.lean }; }
  fits(t, st, w) { let n = t.length; while (n && width(t.slice(0, n), st) > w) n--; return t.slice(0, n); }   // whole characters only
  scrolled(it, t, st, long) {
    const PAUSE = 1500, step = Math.floor(1000 / (it.mode >> 2)), end = () => width(t.slice(it.sc.pos), st) <= it.w;
    if (!long) { it.sc = null; return t; }
    if (!it.sc || it.sc.text !== t) it.sc = { text: t, pos: 0, due: this.now + PAUSE };
    else if (this.now >= it.sc.due) {
      if (it.sc.pos && end()) { it.sc.pos = 0; it.sc.due = this.now + PAUSE; }                  // the end was shown: start again
      else { it.sc.pos++; it.sc.due = this.now + (end() ? PAUSE : step); }
    }
    return this.fits(t.slice(it.sc.pos), st, it.w);
  }
  outside(it, t, x, w, bottom) { if (x < 0 || x + w > 320 || bottom > 240) this.warn.set(it, it.icon ? null : textOf(t)); else this.warn.delete(it); }
  /* how far down letters of height H go in a box of height h */
  down(it, H) { return it.va < 2 ? 0 : it.va === 2 ? it.h - H >> 1 : it.h - H; }
  text(it, R) {
    const o = it.last, full = this.words(it, R), st = this.style(it), col = this.pick(it, it.col, R);
    let t = full, W = width(t, st);
    while (it.mode === 1 && W > it.w && st.aspect > .1) { st.aspect = Math.fround(st.aspect * Math.min(.99, it.w / W)); W = width(t, st); }
    const long = it.w > 0 && W > it.w, H = (use(st), C.height()), all = it.h || H, y = it.h ? it.y + this.down(it, H) : it.y;
    if (it.mode & 2) { t = this.scrolled(it, t, st, long); W = width(t, st); }
    else if (long) { t = this.fits(t, st, it.w); W = width(t, st); }
    const x0 = it.w ? (long ? it.x : it.x + [0, Math.floor((it.w - W) / 2), it.w - W][it.al]) : it.x - [0, W >> 1, W][it.al];
    const back = st.back = this.under(it, it.w ? it.x + (it.w >> 1) : x0 + (W >> 1), it.y + (all >> 1));
    st.fore = col;
    this.outside(it, t, x0, W, it.y + all);
    if (o && o.t === t && o.col === col && o.x === x0 && o.W === W && o.aspect === st.aspect && o.back === back) return;
    const [bx, bw] = it.h && it.w ? [it.x, it.w] : [x0, W];                     // with a height, the whole box belongs to the text
    let cut = 0;
    if (o) {
      if (o.col === col && o.x === x0 && o.aspect === st.aspect) cut = firstNew(o.t, t, st);
      const [ty, th] = it.w ? [y, H] : [it.y, all];
      this.fill(o.x, ty, Math.min(x0 - o.x, o.W), th, back);
      const e = Math.max(x0 + W, o.x); this.fill(e, ty, o.x + o.W - e, th, back);
    } else if (it.h) { this.fill(bx, y, x0 - bx, H, back); this.fill(x0 + W, y, bx + bw - x0 - W, H, back); }
    if (it.h && !(o && o.back === back && (it.w || o.x === x0 && o.W === W))) { this.fill(bx, it.y, bw, y - it.y, back); this.fill(bx, y + H, bw, it.y + all - y - H, back); }
    drawText(x0, y, t, st, cut);
    it.last = { t, col, x: x0, W, aspect: st.aspect, back, rect: [bx, it.y, bw, all] };
  }
  /* Texts one after the other on the same baseline. One with a height and a "valign" goes by its own box instead, which starts at the top of the row */
  row(it, R) {
    let runs, x, scale = 1, cuts = it.w && it.mode === 0;
    for (;;) {
      runs = []; x = 0;
      for (const q of it.runs) {
        const st = this.style(q, scale), col = this.pick(q, q.col, R), all = this.words(q, R);
        let t = all;
        if (cuts) t = runs.length && runs[runs.length - 1].cut ? '' : this.fits(t, st, it.w - x);     // nothing after a dropped character
        st.fore = col;
        const W = width(t, st);
        runs.push({ t, col, x, W, h: C.height(), base: C.baseline(), cut: t.length < all.length, st }); x += W;
      }
      if (it.mode !== 1 || x <= it.w || cuts) break;
      scale *= Math.min(.99, it.w / x); cuts = scale < .05;                     // letters do not get narrower than a tenth: then the end is cut off
    }
    const top = Math.max(0, ...runs.map((q, i) => it.runs[i].va ? 0 : q.base));
    runs.forEach((q, i) => { q.y = it.runs[i].va ? this.down(it.runs[i], q.h) : top - q.base; });
    const H = Math.max(...runs.map((q, i) => Math.max(q.y + q.h, it.runs[i].h))), all = it.h || H, dy = it.h ? this.down(it, H) : 0;
    const x0 = it.w ? it.x + [0, Math.floor((it.w - x) / 2), it.w - x][it.al] : it.x - [0, x >> 1, x][it.al], back = this.under(it, x0 + (x >> 1), it.y + (all >> 1));
    this.outside(it, runs.filter(q => !q.st.icon).map(q => q.t).join(''), x0, x, it.y + all);
    /* was = what may still be on the screen, also if all of it has to be drawn again */
    const o = it.last, was = o || it.was, still = was && was.x === x0 && was.W === x && was.back === back && was.runs.every((q, i) => q.x === runs[i].x && q.W === runs[i].W), same = o && still;
    const [bx, bw] = it.h && it.w ? [it.x, it.w] : [x0, x];
    if (o && !same) {                           // what the old one has beside the new one
      this.fill(o.x, it.y, Math.min(x0 - o.x, o.W), all, o.back);
      const e = Math.max(x0 + x, o.x); this.fill(e, it.y, o.x + o.W - e, all, o.back);
    } else if (!o && it.h) { this.fill(bx, it.y, x0 - bx, all, back); this.fill(x0 + x, it.y, bx + bw - x0 - x, all, back); }
    runs.forEach((q, i) => {
      let cut = 0;
      q.st.back = back;
      if (same) {
        const p = o.runs[i];
        if (p.t === q.t && p.col === q.col) return;
        if (p.col === q.col) cut = firstNew(p.t, q.t, q.st);
      } else {                                  // above and below the letters: taller ones may have been there
        const X = x0 + q.x, tall = it.h ? all : it.runs[i].h, c = o ? o.back : back;
        const clear = (x, w, h, c) => { this.fill(x, it.y, w, Math.min(dy + q.y, h), c); this.fill(x, it.y + dy + q.y + q.h, w, h - dy - q.y - q.h, c); };
        if (was && !still && tall < all) { const l = Math.max(X, was.x); clear(l, Math.min(X + q.W, was.x + was.W) - l, all, c); }
        if (tall) clear(X, q.W, tall, back);
      }
      drawText(x0 + q.x, it.y + dy + q.y, q.t, q.st, cut);
    });
    it.last = { runs, back, x: x0, W: x, rect: [bx, it.y, bw, all] };
  }
  /* Texts and bars that share pixels leave marks when only one of them is redrawn: [item, item] pairs in the present picture */
  overlaps() {
    const on = this.items.map((it, i) => [it, i]).filter(([it]) => it.on && it.last && it.k !== 1), out = [];
    on.forEach(([a, i], n) => { for (const [b, j] of on.slice(n + 1)) {
      if (b.k === 7) continue;                    // a line on top is drawn again whenever something beneath it changes
      const p = this.rect(a), q = this.rect(b);
      if (a.k === 7) { if (this.touches(a, q)) out.push([i, j]); continue; }
      if (p[0] < q[0] + q[2] && q[0] < p[0] + p[2] && p[1] < q[1] + q[3] && q[1] < p[1] + p[3]) out.push([i, j]);
    } });
    return out;
  }
}

const api = { GLOBALS, FIELDS, ROLES, STATES, ENUMS, LABELS, ICONS, ICON_OF, BUILTIN, SEGMENTS, SHADES, PROPS, LayoutError, compile, start, Screen, tone, rgb, fb: null };
return api;
})();
if (typeof module !== 'undefined') module.exports = UI;
