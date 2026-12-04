# Patch design

`GOTCHAS.md` is about making a file the device accepts. This is about making a
patch that works musically. All of it came from building patches, playing them
at rehearsal, and being told what was wrong.

---

## Mono blocks destroy stereo, silently

The manual states the mechanism: "All Amp, Preamp, Poly effects, and Clone
blocks are mono-only, so any stereo signal sent into these block types will be
collapsed to mono," and "adding a mono effect block will collapse any preceding
stereo signal on the same Path to mono." **Poly effects being mono-only is easy
to miss** — a Poly Sustain or Feedbacker late in a chain collapses everything
upstream of it.

A single-slot **cab** block does it too: one cab sums its input to mono, two
cabs pass stereo through.

But not every one of these is a bug. A mono source through one cab puts
identical audio on left and right, so a mono block after it loses nothing, and
factory presets put mono EQs and volume blocks after stereo delays constantly.
What is almost always a bug is a mono block downstream of **deliberate hard
panning** — a dual cab with its slots at Left 100 / Right 100, or a Merge with
A and B panned apart. There the stereo image is the point of the patch.
`tools/check-rules.js` flags that case specifically, and stays quiet about the
rest.


**A mono block downstream of the cab — or of the Join — sums hard-panned stereo
back to centre.**

This is the most common way to build a patch that looks stereo and is not. It
has been the root cause four separate times, and in the worst case it is
invisible until someone engages the block:

- A mono flanger sitting after the cab made a dual panned cab pointless. Moving
  it in front of the amp fixed it — mild in that case, because the amp ran near
  clean, so pre- versus post-amp placement mattered much less than it would on a
  cranked amp.
- A mono tremolo sitting after the Join, **bypassed by default**, would have
  collapsed two hard-panned amps the first time the tremolo was used, and never
  before. Nothing would have looked wrong.

**Before moving a mono block, check for a `...Stereo` twin of the same model.**
A mono compressor swapped for `HX2_CompressorDeluxeCompStereo` kept its exact
values and its position, because the stereo version has an **identical
parameter set**. Not every model has a twin — the Gray Flanger does not — and
then you have to choose between moving it and losing the width.

**Verify, do not assume.** After any stereo change, walk the flow and print
every block downstream of the cab or Join, flagging any model ending `Mono`.
It takes five lines and it catches the thing you cannot hear.

Reverb, delay and EQ are **linear**, so a gain block before them sounds
identical to one after. Useful when the only free position is upstream — and
sitting ahead of a reverb has a real advantage: a snapshot change does not
retroactively rescale a tail that is still ringing, so transitions do not jump.

## Hype, before you reach for an EQ

Agoura amps have a `Hype` parameter that HD2 amps do not, and it is easy to
spend an afternoon doing with an EQ block what it does in one control. The
manual's description: increasing it "may subtly or dramatically adjust various
behind-the-scenes parameters to make the amp sound and feel smoother, fuller,
punchier, tighter, and/or more forgiving, but at the expense of accuracy."

So when a patch is harsh on a PA, or a part needs to sit back without losing
its character, try `Hype` first. An EQ block is the right tool for a specific
offending frequency; `Hype` is the right tool for "this is too much like the
real amp and I want it to behave."

## Master is not a level control

On an amp block, `Master` models the real amp's master volume, and the manual
is explicit that it is "highly interactive with all other parameters — the
lower the Master is set, the less effect the other controls will have," with
higher settings giving "more power tube type saturation."

Two consequences:

- **Amp models ship with Master high on purpose**, because that is the real
  amp's sweet spot. Turning it down to tame the volume also flattens the
  tonestack and removes the power-amp character. Use the block's `Level`
  (Agoura) or a gain block after the cab instead.
- **Changing Master changes where the amp breaks up.** If a snapshot starts
  distorting after you raise Master, that is the model working correctly, not a
  level bug — fix it at the drive stage, not by undoing the Master.

## Spend DSP across both paths

`flow[0]` and `flow[1]` are separate processors. The manual's advice, which is
also the fix for most "DSP full" messages: put pre-effects, amp and cab on
Path 1, set its output block to `Path 2A`, and put the post-effects on Path 2.
Everything on one path uses half the device.

Cheap blocks: Cab, EQ, Dynamics, Volume/Pan, Send/Return. Expensive: Amp,
Clone, Reverb, Poly. A stereo effect costs roughly twice its mono version,
which is a real argument for mono effects *before* the amp — they are summed
to mono there anyway.

## Keep the three level jobs apart

| Control | Job | Snapshot-controlled? |
|---|---|---|
| preset **output** block `gain` | how loud this PATCH is vs your others | **No — one value** |
| a `VolPanGainStereo` block at the end of the chain | per-snapshot level, in dB | Yes |
| amp `Level`/`ChVol`, cab `Level`, amp drives | the left/right mix and the voicing | **No — frozen** |

Mixing these is what makes balancing unmanageable. The failure that prompted
this: a verse was being pulled back by moving four controls at once — amp
`ChVol`, one cab `Level`, the other amp's `Level` and its cab `Level`. Three
distinct problems resulted:

1. Four controls in two different units that interact. Changing the verse level
   meant four coordinated edits.
2. **`ChVol` is not a level control.** It is a 0–1 taper, so using it for level
   re-voices the amp — and near the top of the taper it barely changes the level
   at all. A `0.85 → 0.97` "boost" was inaudible, which read as the boost being
   broken rather than as the wrong control.
3. **The two sides moved by different amounts, so the stereo image slid
   sideways between snapshots.** This is the one that is hard to diagnose by
   ear: it reads as the sound jumping, not as a level error.

Amp **drives** count as voicing and must be frozen too. Leaving
`Drive`/`NrmDrv`/`BrtDrv` snapshotted changes breakup per snapshot, which fights
a level control.

The payoff: one number per snapshot, and all your patches work the same way —
which matters when you are editing on the unit at rehearsal rather than at a
desk.

## Set the amp trim from the amp, never from another patch

The amp `Level` is the one trim that decides whether a patch is loud enough at
all, and there are two tempting ways to choose it that are both wrong:

- **from the model's observed range in the corpus.** The range tells you what
  the parameter accepts, not what this amp at this drive needs.
- **from what another patch in your set uses.** This is the one that bites. A
  cranked high-gain preamp generates enormous level and needs a big negative
  trim — around `-15 dB` is normal for one. A clean amp at `Drive 3.8`
  generates very little and may want a POSITIVE trim. Copy the first number
  onto the second amp and the patch is 14 dB short.

Three patches built that way measured `-20 dBFS` peaks at the speakers while
being played hard. Nothing flagged it, because every value was individually
inside its observed range.

**What does not work: normalising the set.** It is tempting to sum each preset's
static trim (amp + cab + gain block + output) and bring every patch to the same
total. Two measurements say no:

- A set levelled **by ear** on real speakers read `-15.6`, `-11.6`, `-7.3`
  and `+2.0` on that sum — the same spread as the patches that were far too
  quiet. The sum does not predict loudness, because it cannot see the amp's own
  gain.
- **Line 6's own factory presets show no compensation curve to copy.** Across
  the 81 that carry an amp block, the median static trim per drive bin runs
  `-4.5` to `-19.3` with no trend against drive — the least-squares slope is
  slightly positive — and single bins span 34 dB.

**What does work** is comparing one amp MODEL's trim across the patches that use
it. Four instances of one Plexi agreeing inside 1.2 dB, one of them in a patch
levelled by ear, is strong evidence; a fifth sitting 7 dB away is the outlier,
and the four are right. `tools/report-levels.js` prints that grouping and
flags same-model spread. After that it is ears — there is no number in the file
that substitutes for playing it.

One arithmetic trap when you do sum trims: **hard-panned legs are parallel, so
they average, not add.** Summing two cabs at +6 dB reports +12 and overstates
the patch by 6 dB.

## Level alone cannot make a hard-played part sit back

If someone digs in on a verse, a level cut scales the transients down too and
they still punch through. That is a **dynamics** problem, not a volume one.

Four cues push a part back. Only one costs dynamics:

| Cue | Costs dynamics? |
|---|---|
| level, via the gain block | no |
| a deeper cut in the harsh band (2–3 kHz) | no |
| more reverb — wet reads as distance | no |
| heavier compression | **yes, all of it** |

Use all four and the part sits back convincingly: quieter, duller, further away
and squashed. Then when the player asks for *more dynamics* in that same part —
which sounds contradictory and is not — you take the compressor right off and
let the other three hold it back. Name the conflict, then give back the only
control that was hurting.

A mid lift is what makes a solo **audible**; level alone just makes it louder.

## The guitar matters more than most tone requests

Ask which guitar and pickup before voicing anything. Most published settings
assume a bright, thin, low-output single coil, and a bridge humbucker is the
opposite in every way that counts.

| | Bridge humbucker | Bridge single coil |
|---|---|---|
| output | hot | much lower |
| lows / low mids | thick | thin |
| harsh band | ~2.6 kHz, broad push | ~3.2 kHz, spiky and wiry |
| top above 5 kHz | noticeably less | much more |

Consequences, each learned by getting it wrong first:

- **"Harsh" is usually 2–3 kHz, not treble.** A PA tends to emphasise the same
  region the pickup pushes, so the two stack — which is why a patch is fine at
  home and harsh in the room. Fix it with a **narrow** dip (Q ≈ 1.1): pick
  attack lives in the same 2–4 kHz span and a broad roll-off costs definition.
- **Do not add low-mid "body" for warmth with a humbucker.** It already has that
  weight; a low shelf lift reads as boxy. Raise Low Cut instead. For a
  single-coil patch the same shelf inverts to roughly **+1.5 dB** — it is the
  only control that flips direction between the two.
- **Treble and presence go UP, not down,** relative to a single-coil setting,
  because the humbucker has less top. Cutting treble it does not have is a real
  and easy mistake.
- **Drive goes DOWN** relative to a single-coil setting; the hot pickup drives
  the amp harder for the same knob position.

**A thin-source voicing is detectable:** high Treble *with* scooped Mid. That is
how you make a thin single coil glassy, and with a humbucker it goes honky. If a
patch scores like that and is being played with a humbucker, it was probably
voiced for a different guitar. (The test does not apply to amps with no Mid
control — several two-band models exist.)

### Every correction above is RELATIVE, so check what the reference actually was

The four consequences are stated against a single-coil reference because that is
the usual case, not because it is the only one. **Check the reference pickup
before applying them,** especially for a song patch: the guitar on the record is
a fact you can look up, and it is sometimes a humbucker already.

Dave Murray's trademark is a Stratocaster with a *hot bridge humbucker* — so for
an Iron Maiden patch the corrections largely cancel: Drive takes no reduction,
Treble and Presence take no lift, and the correction EQ shrinks to the low mids
plus the 2.6 kHz dip (which is about the player's own pickup and PA, not about
the record). Applying the full table there would have produced a thin,
over-bright patch by *correcting for a difference that was not there*.

What survives even then is the **body**: a Les Paul is thicker and darker than a
Strat carrying the same pickup, so the low-mid trim stays. Pickup and body are
two separate corrections, and only one of them cancels.

### A no-clean-channel amp cleans up at the INPUT, not the gain knob

Worth knowing before building a clean snapshot on a cranked-amp model. Several
Marshall-style models carry a `Jack` parameter — the amp's low- and
high-sensitivity inputs — and the low input, with the power-amp control **wide
open** and the preamp barely moved, is a genuinely clean sound rather than a
throttled dirty one. Winding `Drive` down instead gives a thin, lifeless clean,
because on these amps the preamp is where the character is and the power amp is
where the headroom is.

Line 6's own factory presets do it the first way; one of them (`Abe Linkin`) has
a "Cleanish" snapshot on a JCM800 2203 that moves `Jack`, `Master`, `Presence`
and the amp's level, and leaves `Drive` almost alone. If your corpus has a
factory preset on the model you are building, look at how it switches: that is
free, device-made evidence about an amp you may never have played.

## Staccato playing and ambience

For short, muted, syncopated playing the silences carry the groove, so nothing
may fill them in:

- **Shorten the reverb.** A 1.6 s tail smears the gaps that make syncopation
  read as syncopation.
- **Leave a short slap delay alone.** 100–150 ms with low feedback reinforces a
  staccato figure rather than blurring it. Long trails are the problem, not
  delay as such.
- **Keep the pick attack.** It lives around 2–4 kHz, the same place as the
  harshness, so the fix is a narrow dip rather than a broad roll-off.
- A gentle input gate makes mutes go quiet. Watch the threshold against pickup
  output — a setting that suits a humbucker will chop quiet notes from a single
  coil.

## Snapshot design

- Name them for what they do in the song, not what they are. "SNAPSHOT 1" tells
  you nothing on a dark stage. Ten characters.
- A snapshot that is "the same as X but with Y" is best expressed that way in
  code: copy **every** per-snapshot value from X, then override only Y. Spelled
  out as a list of values you will forget one, and it will silently keep a value
  from somewhere else.
- Changing a solo boost means changing it in **every** snapshot that has one.
  Two solo variants drift apart otherwise.
- **Prove the per-snapshot values actually landed.** A factory silently ignores
  an option it does not support, so a control you believe moves can be frozen
  at one value with nothing to show it -- the file is valid and the comments
  still claim it moves. Name the options object and call
  `assertSnapsReached(block, opts, label)` on the built block. The failure mode
  reaches you as "these snapshots sound quite similar", which is slow and
  expensive feedback; see GOTCHAS.md section 21.

## Two cabs, panned apart

The vendor endorses the technique this toolkit uses to make a single-amp patch
stereo. From the Cab parameters: "For stereo setups, the Cab block can sound
much wider if the two sides are panned opposite of one another (Left 100 and
Right 100)," with the matching warning to "keep this set to Center when using a
single Cab or when mono output is desired."

The `Cab > Cab Link` option exists for exactly this: same cab on both sides,
different mics — or the same mic at different positions or distances. Two mic
images of one amp, so the amp voicing is untouched.

## Mono compatibility

Hard-panned cabs or amps **partially comb-filter when summed to mono**. If a
mono PA thins the patch out, pull the pans in from 0/10 toward 3/7 rather than
abandoning the width. Say so in `meta.info` — the person debugging it in a
venue is probably not you.
