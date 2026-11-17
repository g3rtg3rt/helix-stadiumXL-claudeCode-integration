#!/usr/bin/env node
/*
 * check-exposure.js: can every parameter a factory writes be SET at all?
 * Copyright (C) 2026 g3rtg3rt
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * This program is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General
 * Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this program. If not, see <https://www.gnu.org/licenses/>.
 */
/*
 * check-snaps.js asks whether every factory OPTION can move per snapshot.
 * This asks the question one step earlier, which is the one that bites:
 *
 *     is every PARAMETER a factory writes either settable, or declared
 *     frozen with a reason?
 *
 * WHY THIS EXISTS. A patch's clean snapshots were breaking up on the device.
 * The cause was `Master` -- the POWER AMP -- sitting wide open at 1.0 in every
 * snapshot, which saturates on its own whatever the preamp is doing and
 * whichever channel is selected. The identical fault had been found and fixed
 * in one builder three weeks earlier and the lesson did not transfer, because
 * the shared factories hard-coded `Master: v(1.0)` with no option at all.
 *
 * Nothing could see it. check-snaps.js audits the options a factory HAS, not
 * the parameters it WRITES, so a parameter with no option is invisible to it:
 * there is no option to report as unable to move. Every other check in this
 * toolkit asks whether the value written is well formed, and a value nobody
 * can change writes perfectly well-formed output. The gap was structural,
 * not careless.
 *
 * Run against the author's own set it then found two more of the same shape
 * before its declaration table was finished: a second power amp (`MasterVol`)
 * pinned at maximum on a CLEAN amp, and a tape delay's `Headroom` pinned at
 * the bottom of its observed range, so the tape saturated as early as it
 * could.
 *
 * TWO OUTPUTS, and the second is the point.
 *
 *   FAILURE -- a parameter that is neither settable nor declared. Fix it by
 *   taking an option, or by declaring it below WITH A REASON. The reason is
 *   the deliverable: a table of names and no reasons would train everyone to
 *   rubber-stamp the next addition. A declaration that matches nothing is
 *   also a failure, so the table cannot rot into boilerplate nobody reads.
 *
 *   ADVISORY -- a parameter that IS declared frozen but whose value sits at
 *   the TOP or BOTTOM of what the device has ever been observed to use for
 *   that model. That is the shape of the bug above exactly: not a malformed
 *   value, but a voicing decision pinned at an extreme and never revisited.
 *   Listed for review, not failed, because some are correct -- and it is what
 *   caught both extra findings, including a wildcard declaration whose stated
 *   reason described only one of its two matches. A wildcard like that is
 *   worse than no declaration, because it reads as considered.
 *
 * Usage: node tools/check-exposure.js
 */
const fs = require('fs');
const path = require('path');

const P = __dirname;
const ROOT = path.join(P, '..');
let fail = 0;

/* ------------------------------------------------------------------ *
 * declared frozen, with the reason
 * ------------------------------------------------------------------ *
 * Keys: `factory.Param`, `*.Param` for every factory, or `*.Prefix*` for a
 * family. A spread of a shared constant is keyed `*....CONST`.
 *
 * The bar for an entry is a REASON that would survive being read back. Three
 * kinds qualify and nothing else does:
 *
 *   (a) it is not a user control -- device bookkeeping, an IR handle, a
 *       structural field the editor never shows as a knob;
 *   (b) it is an enum or switch whose index-to-meaning mapping is not
 *       documented anywhere checkable, and guessing an enum is how you get a
 *       delay in the wrong subdivision or a chorus switched to vibrato;
 *   (c) it is a voicing decision that is deliberately the same in every patch,
 *       and the reason says why.
 *
 * "I did not need to change it" is NOT a reason. That is how Master got here.
 */
const FROZEN_PARAM = {
  /* (a) not user controls -------------------------------------------- */
  '*....AGOURA_EXTRA': 'the CabIdx field firmware 1.4.1 added, spread in from a shared constant so one definition covers every Agoura amp; -1 is this format\'s unset marker and the cab is a separate block here',
  '*....AMP_CAB_EQ': 'the amp-side cab-EQ shelf/peak fields, all flat in every corpus instance; the editor exposes them only when an amp+cab block is used, which this toolkit never builds',
  '*.AmpCab*': 'see AMP_CAB_EQ -- flat in every corpus instance of every model',
  '*.IrData': 'the impulse-response handle for a user IR; 0 means the stock cab',
  '*.Angle': 'mic angle, 0 in every corpus instance of every cab; the device exposes it but no factory preset moves it',
  '*.Delay': 'the cab block\'s own time-align delay, 0 everywhere in the corpus',
  '*.Ripple': 'power-supply ripple, 0 in every corpus instance; an Agoura structural field rather than a dial',
  '*.MatrFreq': 'reverb matrix frequency, a fixed character field; constant across every corpus instance of the model',
  '*.VarDelayAmpl': 'plate modulation depth, constant across the corpus',
  '*.AmpCabZIir': 'see AmpCab*',

  /* (b) enums and switches whose mapping is not documented ----------- */
  '*.SyncSelect1': 'the tempo-sync SUBDIVISION enum. Its index-to-division mapping is not documented anywhere checkable, and guessing it puts a delay in the wrong subdivision -- so sync stays off and the division is picked on the device screen',
  '*.TempoSync1': 'off on purpose, because the subdivision enum beside it cannot be set from evidence -- see SyncSelect1',
  '*.WaveShape': 'LFO shape enum, mapping undocumented',
  '*.ModulationMode': 'modulation mode enum, mapping undocumented',
  '*.Scale': 'pitch-tracking scale enum, mapping undocumented; 1.0 is what every corpus instance holds',
  '*.Type': 'compressor type switch; the corpus holds one value and the other is unidentified',
  '*.DryThru': 'dry-through switch; one value across the corpus and no documentation of the other',
  '*.Mode': 'chorus/vibrato switch on the CE-1 and the trem. false is a chorus sound in every corpus instance; flipping it on a guess turns a chorused intro into a vibrato',
  '*.Manual': 'Trinity Chorus manual/preset switch; corpus-constant pair with Preset',
  '*.Preset': 'see Manual',
  '*.*Boost': 'Trinity Chorus per-voice boost switches, all false across the corpus',
  '*.*Enable': 'the parametric EQ band enables. All bands stay enabled and a band is neutralised by setting its gain to 0 instead, so that the sheet shows WHAT is flat rather than what is switched off',
  '*.*Slope': 'EQ filter slope enum; the corpus holds one value per filter',
  '*.enable': 'the split block\'s own enable, which is routing rather than a parameter',
  '*.B Polarity': 'join leg polarity invert. false everywhere; flipping it is a repair for a miswired rig, not a voicing choice',
  '*.VolumeTaper': 'volume-pedal taper switch, true in every corpus instance',
  '*.Pad': 'input pad. The manual calls it Off/Inst vs On/Line and 1 is Off/Inst, which is correct for a guitar and what 130 of 142 corpus input blocks hold',

  /* (c) deliberate voicing, same in every patch ---------------------- */
  '*.HighQ': 'EQ band Q. 0.707 is one octave, the neutral choice; the MID band\'s Q is settable because that is the band this toolkit uses as a narrow corrective dip',
  '*.LowQ': 'see HighQ',
  '*.Cents1': 'fine-tune offset on a pitch block used only for whole semitones',
  '*.Time1': 'pitch-voice delay, 0 so the shifted voice is not also an echo',
  '*.Bias': 'Mark-series bias, 0.5 = centred, corpus-constant',
  '*.BiasX': 'see Bias',
  '*.XPrePost': 'impedance pre/post switch, corpus-constant per model',
  '*.PrePost': 'see XPrePost',
  '*.ZPrePost': 'see XPrePost',
  '*.VibBass': 'the VIBRATO channel\'s own tone stack. This toolkit selects the Normal channel, so these voice a channel no patch uses -- left at their corpus values rather than invented',
  '*.VibTreb': 'see VibBass',
  '*.VibMid': 'see VibBass',
  '*.VibBright': 'see VibBass',
  '*.VibratoVolume': 'see VibBass',
  /* NOT a wildcard. `*.Headroom` used to cover this, and it was also silently
   * covering the tape delay's Headroom -- a different parameter on a different
   * block, which sets where the tape starts to saturate and which was pinned
   * at the BOTTOM of its observed range. The advisory below is what caught it;
   * a wildcard whose reason only describes one of its matches is worse than no
   * declaration, because it reads as considered. */
  'grayFlanger.Headroom': 'flanger input headroom, 0 in every corpus instance of the model',
  '*.ERLevel': 'early-reflection level, a fixed character field of the room model',
  '*.BassBoost': 'reverb low-end character, corpus-constant on this model',
  '*.BassFreq': 'see BassBoost',
  '*.Depth': 'reverse-delay modulation depth, corpus-constant',
  '*.Speed': 'reverse-delay modulation rate, corpus-constant',
  '*.Predelay': 'chorus pre-delay, corpus-constant on this model',
  '*.Tone': 'the stock chorus tone control, corpus-constant; the pedals that need a tone control take one',
  '*.LowShelfFreq': 'mono EQ low-shelf corner. The STEREO parametric takes it, and that is the block every patch here uses for correction',
  '*.LowShelfGain': 'see LowShelfFreq',
  '*.Spread': 'stereo spread, full in every corpus instance of these stereo models',
  '*.Sag': 'power-supply sag. 0 in every corpus instance of every Agoura amp; it interacts with drive in a way nothing here has measured',
  '*.Hype': 'Agoura presence/aggression. Set per amp in the patches that take it; the factories that pin it at 0 are the ones whose corpus instances are all 0',
  '*.Pan': 'cab pan. The DUAL-cab factories set it per slot to hard left and right, which is the stereo image; the single-cab factory centres it',
  'outputMatrix.pan': 'output pan, centred; the image is made at the join or the cabs',
  'outputPath2.gain': 'the path-1-into-path-2 route, which is a route and not a level -- the level is the LAST OutputMatrix',
  'inputNone.threshold': 'the unused second path\'s input; its gate is off, so the threshold is inert',
  'inputNone.decay': 'see inputNone.threshold',
  'inputNone.noiseGate': 'off, because path 2 takes no instrument input',
  'inputInst.Trim': 'input trim. The manual warns that anything other than 0.0 dB "may result in a less than accurate response", so it stays at unity and level is made later',
  'polyDowntune.Mix': 'a downtune block is fully wet by definition -- a dry blend would sound the original pitch against the detuned one',

  /* The fx blocks' own output trim, in dB, 0 = unity. Frozen DELIBERATELY and
   * this is the reason, not a shrug: level in this toolkit has exactly three
   * jobs in three places -- the preset output block for cross-patch level, ONE
   * gain block for per-snapshot level, and the amp/cab trims for the L/R mix.
   * Giving every effect its own level option is how you end up pulling a verse
   * back with four interacting controls in two different units, which
   * docs/PATCH-DESIGN.md records as the mistake that prompted the rule. A
   * block that needs its own makeup gain gets an option, as the pedals with a
   * real Level knob already do. */
  '*.Level': 'the block\'s own output trim, 0 dB = unity. Level has three jobs in three places here (output block, one gain block, amp/cab trims) and an effect with its own level option is how a patch becomes unbalanceable -- see docs/PATCH-DESIGN.md. Pedals whose Level is a real front-panel knob take an option instead',
  'inputNone.Trim': 'the unused second path\'s input trim; nothing is plugged into it',
  'outputPath2.pan': 'the path-1-into-path-2 route is mono into the next path, so its pan is centred by definition -- the image is made later',
};

const keys = Object.keys(FROZEN_PARAM);
function declared(fac, param) {
  const direct = `${fac}.${param}`;
  if (FROZEN_PARAM[direct]) return direct;
  if (FROZEN_PARAM[`*.${param}`]) return `*.${param}`;
  for (const k of keys) {
    if (!k.startsWith('*.') || !k.includes('*', 2)) continue;
    const pat = k.slice(2);
    const re = new RegExp(`^${pat.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    if (re.test(param)) return k;
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * the scanner
 * ------------------------------------------------------------------ */

const stripComments = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));

function splitTop(body) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if ('{[('.includes(c)) depth += 1;
    else if ('}])'.includes(c)) depth -= 1;
    else if (c === ',' && depth === 0) { parts.push(body.slice(start, i)); start = i + 1; }
  }
  parts.push(body.slice(start));
  return parts;
}

/* Every `params: { ... }` block in a factory, brace-balanced. A factory can
 * hold more than one -- dualCab builds a slot per side. */
function paramBlocks(src) {
  const out = [];
  let i = 0;
  for (;;) {
    const k = src.indexOf('params:', i);
    if (k < 0) break;
    const open = src.indexOf('{', k);
    if (open < 0) break;
    let depth = 0, j = open;
    for (; j < src.length; j += 1) {
      if ('{['.includes(src[j])) depth += 1;
      else if ('}]'.includes(src[j])) { depth -= 1; if (!depth) break; }
    }
    out.push(src.slice(open + 1, j));
    i = j + 1;
  }
  return out;
}

function entriesOf(body) {
  const out = [];
  for (const p of splitTop(body)) {
    const t = p.trim();
    if (!t) continue;
    if (t.startsWith('...')) { out.push({ param: `...${t.slice(3).trim()}`, expr: '', spread: true }); continue; }
    const m = /^(['"]?)([A-Za-z_$][\w$ ]*?)\1\s*:\s*([\s\S]+)$/.exec(t);
    if (m) out.push({ param: m[2], expr: m[3], spread: false });
  }
  return out;
}

/* Identifiers the factory takes as arguments -- its own signature and any
 * inner arrow. inputInst writes v(threshold) from a destructured argument and
 * dualCab writes v(pan) from an inner one: both ARE settable, just not through
 * an options object, so neither is a finding here. */
function argNames(src) {
  const names = new Set();
  const take = (list) => {
    for (const piece of splitTop(list)) {
      const t = piece.trim();
      if (!t) continue;
      if (t.startsWith('{')) {
        for (const inner of splitTop(t.replace(/^\{|\}\s*(=\s*\{\})?$/g, ''))) {
          const id = /^([A-Za-z_$][\w$]*)/.exec(inner.trim());
          if (id) names.add(id[1]);
        }
        continue;
      }
      const id = /^([A-Za-z_$][\w$]*)/.exec(t);
      if (id) names.add(id[1]);
    }
  };
  for (const m of src.matchAll(/\(([^()]*)\)\s*=>/g)) take(m[1]);
  const outer = /^(?:const|function)\s+[A-Za-z_$][\w$]*\s*=?\s*\(([^()]*)\)/.exec(src);
  if (outer) take(outer[1]);
  return names;
}

function scan(file) {
  const lines = stripComments(fs.readFileSync(file, 'utf8')).split('\n');
  const starts = [];
  lines.forEach((l, i) => {
    const m = /^(?:const|function)\s+([A-Za-z_$][\w$]*)\s*(?:=\s*)?\(/.exec(l);
    if (m) starts.push([m[1], i]);
  });
  const out = [];
  for (let k = 0; k < starts.length; k += 1) {
    const [name, i] = starts[k];
    const end = k + 1 < starts.length ? starts[k + 1][1] : lines.length;
    const src = lines.slice(i, end).join('\n');
    if (!/block\(\{/.test(src)) continue;
    const alias = new Set(['o']);
    for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*\{[^}]*\.\.\.o\b/g)) alias.add(m[1]);
    const models = [...src.matchAll(/model:\s*[`'"]([A-Za-z0-9_]+)[`'"]/g)].map((m) => m[1]);
    out.push({ name, line: i + 1, src, alias, models });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * observed ranges, for the advisory
 * ------------------------------------------------------------------ */

function corpusRanges(dir) {
  const r = new Map();   // MODEL|PARAM -> {min, max, n}
  if (!fs.existsSync(dir)) return r;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.hsp') || /\(Conflicted copy /i.test(e.name)) continue;
      let j;
      try { j = JSON.parse(fs.readFileSync(p).subarray(8).toString('utf8')); } catch { continue; }
      for (const flow of j.preset.flow) {
        for (const [id, b] of Object.entries(flow)) {
          if (id === '@enabled' || !b.slot) continue;
          for (const s of b.slot) {
            if (!s || !s.model || !s.params) continue;
            for (const [k, pv] of Object.entries(s.params)) {
              const vals = (pv.snapshots ? [pv.value, ...pv.snapshots] : [pv.value])
                .filter((x) => typeof x === 'number');
              if (!vals.length) continue;
              const key = `${s.model}|${k}`;
              const cur = r.get(key) || { min: Infinity, max: -Infinity, n: 0 };
              for (const x of vals) { cur.min = Math.min(cur.min, x); cur.max = Math.max(cur.max, x); }
              cur.n += 1;
              r.set(key, cur);
            }
          }
        }
      }
    }
  }(dir));
  return r;
}

/* ------------------------------------------------------------------ *
 * run
 * ------------------------------------------------------------------ */

/* Conflict copies are stale snapshots of a builder, and auditing one reports
 * findings against code nobody runs -- and buries the real ones behind
 * duplicates of every factory. The file walkers here carry the same filter. */
const EX = path.join(ROOT, 'examples');
const BUILDERS = [
  path.join(ROOT, 'lib', 'builders.js'),
  ...(fs.existsSync(EX) ? fs.readdirSync(EX)
    .filter((f) => /^build-.*[.]js$/.test(f) && !/[(]Conflicted copy /i.test(f)).sort()
    .map((f) => path.join(EX, f)) : []),
].filter((f) => fs.existsSync(f));

const ranges = corpusRanges(process.env.HELIX_CORPUS || path.join(ROOT, 'corpus'));

const undeclared = [];
const edge = [];
let total = 0, settable = 0, frozenOk = 0;
const usedKeys = new Set();

for (const full of BUILDERS) {
  const f = path.relative(ROOT, full).split(path.sep).join('/');
  for (const fac of scan(full)) {
    const aliasRe = new RegExp(`\\b(${[...fac.alias].join('|')})\\.`);
    const args = argNames(fac.src);
    const argRe = args.size ? new RegExp(`\\b(${[...args].join('|')})\\b`) : null;
    for (const body of paramBlocks(fac.src)) {
      for (const e of entriesOf(body)) {
        total += 1;
        const noStr = e.expr.replace(/'[^']*'|"[^"]*"/g, "''");
        if (!e.spread && (aliasRe.test(noStr) || (argRe && argRe.test(noStr)))) { settable += 1; continue; }
        const key = declared(fac.name, e.param);
        if (!key) {
          undeclared.push(`${f}:${fac.line}  ${fac.name}.${e.param} = ${e.expr.replace(/\s+/g, ' ').slice(0, 34)}`);
          continue;
        }
        frozenOk += 1;
        usedKeys.add(key);
        /* The advisory: a frozen value pinned at an extreme of what the device
         * has been observed to use. This is the Master signature. */
        const lit = /^v\(\s*(-?[\d.]+)\s*\)/.exec(e.expr.trim());
        if (!lit) continue;
        const val = Number(lit[1]);
        for (const m of fac.models) {
          const rg = ranges.get(`${m}|${e.param}`);
          if (!rg || rg.n < 3 || rg.min === rg.max) continue;
          if (val === rg.max) edge.push(`${fac.name}.${e.param} = ${val} is the TOP of ${m} (${rg.min} .. ${rg.max}, n=${rg.n})`);
          else if (val === rg.min) edge.push(`${fac.name}.${e.param} = ${val} is the BOTTOM of ${m} (${rg.min} .. ${rg.max}, n=${rg.n})`);
        }
      }
    }
  }
}

console.log(`${BUILDERS.length} builder(s), ${total} parameter(s) written by their factories`);
console.log(`  ${settable} settable, ${frozenOk} declared frozen`);

if (undeclared.length) {
  fail += 1;
  console.log(`\n${undeclared.length} parameter(s) hard-coded and NOT declared:`);
  undeclared.forEach((u) => console.log(`   X ${u}`));
  console.log('\nFix: take an option -- v(o.x ?? default, o.xSnaps) -- or add it to');
  console.log('FROZEN_PARAM with a reason. "I did not need to change it" is not a reason:');
  console.log('that is how a wide-open power amp sat in seven factories unnoticed.');
}

if (edge.length) {
  const uniq = [...new Set(edge)].sort();
  console.log(`\n${uniq.length} declared-frozen parameter(s) pinned at an EXTREME of the observed range.`);
  console.log('Not failures -- review them. This is the shape the Master bug had:');
  uniq.forEach((e) => console.log(`   ? ${e}`));
}

/* A declaration nobody uses is either a parameter that went away or a key that
 * never matched -- both make the table less trustworthy to read. */
const stale = keys.filter((k) => !usedKeys.has(k));
if (stale.length) {
  fail += 1;
  console.log(`\n${stale.length} FROZEN_PARAM key(s) matched nothing. Remove them or fix the key:`);
  stale.forEach((k) => console.log(`   X ${k}`));
}

if (!undeclared.length && !stale.length) {
  console.log(`\nevery parameter is settable or declared, and all ${keys.length} declarations are in use.`);
}
process.exit(fail ? 1 : 0);
