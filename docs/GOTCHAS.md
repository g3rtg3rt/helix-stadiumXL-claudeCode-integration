# Gotchas

Each of these cost something to find. Ordered by what it costs you if you get
it wrong.

---

## 1. Float formatting — this one faults the device

**The firmware tells floats from integers by the decimal point in the JSON
text.** `JSON.stringify` renders `0.0` as `0`, handing a float-typed parameter
an integer. The unit faults: watchdog restart, splash screen, no full boot,
roughly ten seconds after the preset becomes active. It recovers, but you have
to find and delete the preset.

It cannot be fixed with a blanket rule, because `"value": 0` is **correct** under
`Mic` and **fatal** under `Level`.

So the writer does not guess. `lib/device-json.js` learns the correct format per
**model + parameter** from presets the device itself wrote, and reproduces 66 of
69 corpus files byte-for-byte (the other three differ only in float print
precision).

**Never write a `.hsp` with `JSON.stringify`.** Always
`stringify(obj, corpus.numberFormat())`.

This is also why a corpus is mandatory rather than convenient.

### 1a. ...and the learner has a blind spot: a model the corpus predates

Learning the format per **model + parameter** is right, and it means a parameter
the device has never exported *on that model* is unknown even when every other
model agrees about it. The fallback for unknown was float, and that is wrong for
any integer field on any model your corpus only holds older exports of.

Not hypothetical. `CabIdx` arrived in firmware **1.4.1**. The corpus carries it
on 17 amp models, **39 times, always as a bare `-1`, never once as a float** --
while six amp models had only ever been exported *before* 1.4.1 and so carried
no observation of it at all. Those six fell through to float and wrote
`"CabIdx": -1.0` into **twelve shipped presets**: an int-typed index handed a
float, which is the exact failure this writer exists to prevent. A second
instance was hiding behind it -- `SyncSelect1`, a tempo-sync division index, on
the Courtesan Flange.

Nothing caught it. `validate-presets` compares against models the corpus *has*,
`check-structure` looks at shape, `check-ranges` at values, and
`check-reproducible` only asks whether the file matches the builder -- and it
did, because the builder and the file were wrong in the same way.

The fix is a **cross-model consensus fallback**: when `MODEL|PARAM` is unknown,
ask what that parameter name does on other models. Guarded, because a rule
induced from a corpus is only as general as the corpus:

- every observation must agree -- one dissent and the parameter is per-model
- at least 3 distinct models, and at least 8 observations in total

`Attack` is why the guard is needed: a float in milliseconds on eight
compressor models, a bare int on two drive pedals where it is a switch
position. Nine other parameters split the same way, and 337 more are unanimous
but too thin to generalise from. Everything that fails the tests keeps the float
default, so the rule can only **add** knowledge, never overturn it.

Measured when introduced: of 23 presets, 12 changed, **one line each**, and
nothing else in any file moved.

The transferable part is not about `CabIdx`. **A firmware update that adds a
parameter splits your corpus into models that have it and models that do not,
and a per-model rule silently stops applying to the second group.** After an
update the question is not only "are there new models" but "which of my existing
models now have a parameter I hold no example of".

## 2. An unknown model id does not error — the block vanishes

Invent a model id and the firmware silently drops that block on import. No
warning. You get a patch with a hole in it and no indication why.

Every model id must come from your own mined catalogue or from the corpus.

Corollary for tooling: every tool here **checks the corpus against its own rules
first**. If a rule is wrong, you see reference files failing rather than a false
pass on your own output.

## 3. Parameter names are per-model and inconsistent

There is no generic amp interface. Observed, all real:

| Trap | Detail |
|---|---|
| `Treb` vs `Treble` | `Agoura_AmpUSPrincess76` uses `Treb`, and has **no** Mid or Presence |
| `XPrePost` vs `ZPrePost` | `Agoura_AmpRevvCh4Red` spells impedance `XPrePost`; its sibling `Ch3Purple` uses `ZPrePost`. Same family |
| spaces in names | `Ch Level` (Revv), `Spring Count` (Hx Spring), `A Pan` / `B Pan` (Join) |
| `MasterVol` | `Agoura_AmpUSDoubleBlack` calls its master that |
| missing controls | `Agoura_AmpEssexTB30CC` has no Mid or Presence; `NrmDrv`/`BrtDrv` are its **channel volumes**, and its `HighCut` is normalised 0–1, **not Hz** |
| type changes between models | `Channel` is a boolean on Solid 100 and an integer elsewhere |
| switch positions | `Aggression` (Revv) is 0/1/2, **not** a 0–1 knob. Writing `0.5` is a bug `check-ranges.js` will catch |
| built-in graphic EQ | `HD2_AmpCaliIVR1` carries its own 5-band EQ: `80Hz`, `240Hz`, `750Hz`, `2200Hz`, `6600Hz`, in dB |

**Copy the parameter set from a real export.** `lib/builders.js` has one builder
per amp for exactly this reason — resist the urge to unify them.

## 4. Gain staging is per-model and not interchangeable

`Level` means different things on different models. Anchor a new patch to a
measured value for **that amp** from your corpus.

| Amp | Master | Level |
|---|---|---|
| `Agoura_AmpEssexTB30CC` (Vox) | 1.0 | ≈ −12 dB |
| `Agoura_AmpUSLuxeBlack` | 1.0 | ≈ 0 dB |
| `Agoura_AmpEVPanamaRed` | 0.21 | −6.2 dB (cab carries +6 dB) |
| `Agoura_AmpRevvCh4Red` | 0.60 | −10 dB, Drive only 0.35 |
| `Agoura_AmpBritPlexi` | 1.0 | −7 dB |
| `Agoura_AmpBrit2203MV` | 1.0 | **+1.5 dB** (positive) |

Values from one corpus; re-derive from your own. The practical consequence: a
patch whose amp sits near 0 dB will be *much* louder than your others and will
need its output trimmed. Easier to get right at build time.

## 5. `Channel` is a number on most amps and a boolean on some

Many Agoura amps have their channels built in: the manual says they "have two
or more channels of the amp baked in, letting you freely change them with the
knob, from an assigned Stomp switch, or via snapshots." So an amp offering four
eras with three channels each is **one model with a `Channel` parameter**, not
twelve models — and it is snapshot-controllable.

**An amp can have a second such parameter.** The Brit SL100 (Marshall Super
Lead) advertises twelve channels and is **one model with `Era` and `Channel`**:
`Era` 0–3 for '67/'68/'70/'71 and `Channel` 0–2 for Normal/Bright/Jumped. Two
exports of it differing in `Era` alone, and in nothing else, settled that. So
do not assume one parameter covers a multi-channel amp, and do not assume a
twelve-way amp is twelve models.

The trap is the type. Across one corpus:

| Type | Models |
|---|---|
| `number` | AmpegSVT, BritMegaBass, BritPlexi, EssexTB30CC, Matchstick30, USDoubleBlack, USDripBass, USLuxeBlack, USSuperBlack |
| `boolean` | MandarinRockerMk3, Solid100 |

Writing `Channel: 0` on a boolean-typed amp is the wrong JSON type, and the
float-vs-int learning in `lib/device-json.js` will not save you — it
distinguishes float from integer, not number from boolean.

**The channel COUNT does not predict the type, and this doc used to say it
did** ("two-channel amps are written `true`/`false`"). Checked against the
vendor model list, the table above already contradicted it: the Twin Reverb,
Deluxe Reverb and Super Reverb models are each *Normal & Vibrato* — two
channels — and all three are written as numbers, as is the AC-30CC (*Normal and
Top Boost*). Meanwhile the SLO-100 (*Normal & Overdrive*) is a boolean. So
among two-channel amps the type goes both ways and the count tells you nothing;
only the reverse holds, trivially, because a boolean cannot express three
states: **three or more channels is always a number.**

`Bright` has the same split, measured the same way — `true`/`false` on some
models, `0`/`1` on others. Read both per model and never carry either over
from a sibling amp, however closely related.

`tools/check-rules.js` reports the observed type per model and flags a
mismatch. Check it before setting `Channel` on an amp you have not used before.

## 6. Level: Agoura amps have one, HD2 amps do not

They are not interchangeable, and this one costs you a rebuild.

- **Agoura amps** have `Level`. The manual: "Unlike the Master volume, it has
  no effect on the block's tone… a helpful method of balancing apparent preset
  levels against one another." That is a clean level control. Use it.
- **HD2 amps** have **`ChVol`** and no `Level`. `ChVol` is channel volume — it
  feeds the power amp stage, so raising it adds saturation and lowering it
  cleans up. It is a *tone* control that happens to move the level.

Which means: on an HD2 amp there is no tone-neutral level control in the amp
block at all. If you need one, put a `Volume/Pan > Gain` block after the cab
and leave `ChVol` alone. Treating `ChVol` as a level control produces a patch
that breaks up when you turn it up and goes limp when you turn it down.

`Hype` and `Level` appear on every Agoura amp and no HD2 amp; `ChVol` the
reverse. Either one tells you which family you are holding.

### The whole Agoura-vs-HX difference, measured

`ChVol` / `Level` is one line of a clean structural split. Over 30 Agoura amps
and 22 HX/legacy amps in one corpus:

| parameter | Agoura (30) | HX/legacy (22) |
|---|---|---|
| `ChVol` | **0** | **22 — all** |
| `Level` | **29** | **0** |
| `Bias` | **0** | 18 |
| `BiasX` | **0** | 18 |
| `Hum` | **0** | 12 |
| `CabIdx` | 17 — **firmware 1.4+ only** | 0 |
| `ZPrePost` | 26 | 0 |
| `Ripple` / `Sag` | 29 / 29 | 16 / 19 |

So an **Agoura amp is the HX tone and gain section plus an integrated cab and
impedance model**, with the bias trim and the hum control removed and the channel
volume renamed. Worked through on the one documented relative pair —
`HD2_AmpLine6Litigator` (12 parameters) against `Agoura_AmpLine6Prosecutor` (22),
which Line 6 describes as "inspired by Litigator" — the eight shared parameters
are `Bass`, `Drive`, `Master`, `Mid`, `Presence`, `Ripple`, `Sag`, `Treble`; the
Agoura side adds the ten `AmpCab*` parameters plus `CabIdx`, `ZPrePost`, `Hype`
and `Level`.

This tells you which parameters **exist**, which is the part that faults the unit
if you get it wrong. It does not give you values, and "inspired by" is not the
same amp, so there is no controlled pair here.

**Both apparent exceptions are spelling, not structure** — which is the usual
answer in this format:

- **Who Watt 103** is the one Agoura amp without `Level`. It spells the same
  control `"Output Volume"`, with a space. See section 11.
- The impedance parameter is `ZPrePost` on 26 Agoura amps, **`PrePost`** on Cali
  2C+ and US Drip Bass, **`XPrePost`** on Revv Ch4 Red, and **absent entirely**
  on Agua 751 — which also carries no `Ripple` and no `Sag`.

## 7. Snapshot names: 10 characters

Hard device limit. 560 corpus names, none longer; factory names are visibly
abbreviated ("Rhythm Bst"). The builder throws rather than letting the device
truncate.

## 8. A `null` inside the valid snapshot range is a hole

Snapshot arrays are always 8 long, `null` marking an invalid slot. Going from
one snapshot to two means **every existing array must be filled in the newly
valid slot**. Miss one and that parameter has no stored value for the new
snapshot.

Likewise, a block with no `@enabled.snapshots` array at all in a multi-snapshot
preset does something undefined on recall rather than something chosen.
`tools/fix-snapshot-coverage.js` fixes both, seeding from current values so
nothing audible changes.

## 9. Verify bytes, not parsed objects

A parse-and-compare round trip is **blind to formatting**, which is the single
thing most likely to be wrong. It will happily report a clean result on a file
that faults the device.

`tools/roundtrip-diff.js` compares bytes. Use it.

## 10. Things that look like constraints and are not

Three stricter assumptions, each disproven by factory files:

- `linkedblock` (amp↔cab) may be **one-way**, may **cross flows**, and an amp
  may have **no cab at all**.
- A cab block's second slot may hold a **different cab model**, not just the same
  one or `NoCab`.
- `source: 0` on a controller means **unassigned** — it is not a missing
  declaration you need to add.

## 11. Parameter names are per-model even within one amp family

Section 3 covers this generally; the Agoura Cali 2C+ is the extreme case and a
good test of whether you are reading the corpus or guessing. On that one model:

- the 5-band graphic EQ keys contain **spaces** and use an **underscore for the
  decimal point** — `'80 Hz'`, `'240 Hz'`, `'750 Hz'`, `'2_2 KHz'`,
  `'6_6 KHz'` — where the HD2 version of the same amp writes `80Hz`, `240Hz`,
  `2200Hz`, `6600Hz` with no spaces at all
- midrange is **`Middle`**, not `Mid`
- impedance is **`PrePost`** — a third spelling, alongside `ZPrePost` on most
  Agoura amps and `XPrePost` on the Revv Ch4
- master is **`MasterVol`**, with a separate `Volume1` and a whole lead channel
  (`LeadDrive`, `LeadMaster`, `LeadBright`)
- `Channel`, `Class`, `Deep`, `ShiftBass` and `ShiftTreble` are **booleans**

**The clearest case is a control that exists on seven amps under six names.** A
jumped or two-channel amp replaces `Drive` with two drive controls — that much is
structural and derivable. What it calls them is not:

| model | the two drive keys |
|---|---|
| Brit Trem Jump (HX) | `NrmDrive`, `BrtDrive` |
| Brit Plexi, Brit SL100 (Agoura) | `NormDrv`, `BrightDrv` |
| Essex TB30CC (Agoura) | `NrmDrv`, `BrtDrv` |
| Who Watt 103 (Agoura) | `NormDrive`, `BrtDrive` |
| Matchstick 30 (Agoura) | `Ch1Drv`, `Ch2Drv` |
| Cartographer (HX) | `Drive`, `Drive2` |

`Nrm` or `Norm`, `Brt` or `Bright`, `Drv` or `Drive`, and one amp numbering its
channels instead of naming them. One concept, seven models, no two spellings in
full agreement.

Cartographer is also worth noting for a different reason: it has two drives
**without being a jumped amp**, so a second drive control is a two-channel feature
that jumping happens to use.

**`AmpCabShelfF` is per-model too**, which is easy to miss because it looks
like boilerplate: 1000 on most Agoura amps, **3000** on US Luxe Black, Cali 2C+
and Prosecutor, and **5355** on German Xtra Red. If your builder spreads a
shared constant for the `AmpCab*` family, override it per model.

## 12. Device features that quietly undo file-level work

Firmware gains conveniences that act on a preset after you generated it. Two
worth knowing about, both from Helix Stadium 1.4:

- **Swap Mono/Stereo Effects** converts a block between its mono and stereo
  version, keeping its settings — useful, and it is exactly the fix for the
  mono-block trap in `docs/PATCH-DESIGN.md`. But the release notes state that
  **snapshot and controller assignments are cleared** when you swap. On a patch
  whose snapshots carry per-snapshot values, or whose block is on an expression
  pedal, swapping on the device throws that away. Swap in the builder instead,
  where the `snapshots` arrays and `controller` blocks travel with the change.
- **`EXP [X] Pedal Position: Per Preset | Global`**
  (Global Settings > Switches/Pedals). Per preset is the default. The manual is
  precise about what Global overrides: the pedal's **position recall**, "even if
  Snapshot Control is currently active for the preset's pedal position
  parameter." It does *not* break the preset's assignments — the pedal still
  controls the parameter, it just keeps its current position across a preset
  change instead of taking the saved one. So a snapshot that parks the wah at
  heel will not do so when this is Global.
- **A newly assigned pedal can look dead until you rock it.** The manual:
  "You may need to rock the pedal back and forth a few times initially for a new
  assignment to begin controlling its parameter." Worth trying before you go
  looking for a bug in the file.

## 13. A stereo variant can add parameters, and which ones depends on the family

`...Mono` and `...Stereo` are separate models. A stereo variant never drops a
parameter, but what it *adds* varies: nothing for dirt, dynamics, EQ, reverb and
wah; `Spread` for almost all modulation; `Scale` and/or `Spread` for delays,
inconsistently; and `PanVoice1` / `PanVoice2` / `PanDry` for pitch effects. See
the table in `docs/FORMAT.md`. Only the first group is safe to derive from the
other variant's bytes.

The reason this is a gotcha rather than a fact: an earlier version of these docs
asserted the additions were always `Spread`, `Scale` or `Stereo`. That was true
of all 36 pairs then in the corpus and false of the format, because none of those
36 was a pitch effect. **An induced rule inherits the corpus's blind spots.**

## 14. Command Center carries fields the manual omits, and one that means nothing

- **`Utility.Level Trim`** is in the bytes and absent from the manual's Utility
  section, which documents only `Action` and `Command`.
- **`snaptarget: true`** is how a snapshot-controlled *command* parameter is
  marked. No block parameter uses it — 0 of 1849 — so copying the block-parameter
  shape yields a command that silently ignores snapshots.
- **`toggle`** is not configuration. It flipped `true` → `false` across two
  saves of one preset with nothing deliberately changed. The real Toggle action
  is `Action: 3`. Write `toggle: false`.
- **Instants cannot take every type.** Instant 1~16 accept all command types
  *except* `PresetSnapshot` and `Utility`; expression pedals and XY axes accept
  MIDI CC only. The device does not offer the others, so an instruction to assign
  one is simply unfollowable.

## 15. The official Model List is not a clean data source

Scraping Line 6's model list is the right way to find what you are missing, but
it needs defensive parsing:

- **The "category" column is the mono/stereo column** for effects. The real
  effect category is a page heading, not a field.
- **Cabs are mixed in with amps** under the Guitar and Bass headings. A leading
  speaker configuration (`4x12`, `1x15`, …) is what separates them — except
  `Soup Pro Ellipse`, which is a cab with no such prefix.
- **The vendor's own spelling drifts between the list and the model id**:
  official *Alpaca Rogue* is `DistAlpacaRouge`, official *Ratatoullie Dist* is
  `DistRatatouille`.
- **Model ids drop words the display name has** — *Mercator Dist* →
  `DistMercator`, *Cali Q Graphic* → `CaliQ`, *Lo Res* → `DL4LowResDelay` — and
  abbreviate others (`Dynamic`→`Dyn`, `Volume`→`Vol`, `One`→`1`).
- **Short names false-positive on substring matching.** *Chrome* matched
  `WahChromeCustomMono`, hiding the fact that Chrome and Chrome Custom are two
  different models (Vox V847 and a modded V847) with no overlap.

Match on tokens with a stem fallback, then **eyeball the borderline band** — and
reverse the match too, so ids that fit no official name reveal the abbreviations
you have not handled.

## 16. Legacy (HX) amps share almost nothing

Across 14 legacy amps in one corpus, exactly **three** parameters are common to
all of them: `Bass`, `ChVol`, `Treble`. Everything else is per-model — Matchstick
has `Cut` and `Ch1Drive`, Grammatico GSG has 20 parameters including `ODSwitch`,
`PAB` and `JazzRock`, Woody Blue has `TuningFork`, `Variamp` and `TFCoarse`,
Cali IV carries a 5-band graphic EQ and SVT-4 Pro a 9-band.

So **no legacy amp can be inferred from another one**. Each needs its own export
before you can build it. Non-jumped channel siblings are the one exception: Solo
Lead Clean, Crunch and OD have identical key sets, so one covers the family —
but a *Jumped* variant generally adds a second drive control and does not.

## 17. A preamp is its amp minus the power stage

A preamp model is the same model without a power amp, and its parameter set says
so literally: it drops the power-amp controls and keeps everything else.

**No preamp in a 12-preamp sample carries `Bias`, `BiasX` or `Ripple`.** Not one.
Those three are power-amp parameters, and 14 of 18 legacy amps have them.
`Presence` goes the same way in 11 of 12, with Line 6 Ventoux the one preamp that
keeps it.

The three controlled pairs — the same model available both as `…Amp…` and
`…Preamp…` — all obey it:

| model | amp | preamp | drops |
|---|---|---|---|
| Derailed Ingrid | 13 | 9 | `Bias`, `BiasX`, `Presence`, `Ripple` |
| Placater Dirty | 17 | 13 | `Bias`, `BiasX`, `Presence`, `Ripple` |
| Woody Blue | 12 | 12 | nothing — **it has none of those four** |

Woody Blue is the case worth dwelling on. An earlier revision of this file used
it as proof that *no* rule existed: one pair identical, one pair losing four
parameters, therefore unpredictable. But Woody Blue's amp has no `Bias`, `BiasX`,
`Presence` or `Ripple` to lose — it is a tuning-fork amp carrying `TFCoarse`,
`TFFine`, `TuningFork` and `Variamp` instead. That pair is identical *because* the
rule applies and finds nothing to remove. **A model the rule does not bite on
looks exactly like proof that there is no rule, as long as the rule is unstated.**

So: derive a preamp as its amp minus `{Bias, BiasX, Ripple}`, treat `Presence` as
a per-model question, and check bytes where you can. Three pairs is enough to
predict with and not enough to be certain.

**Channel variants are a different matter and really are not derivable.**
`HD2_PreampPlacaterClean` has 7 parameters; `HD2_PreampPlacaterDirty` has 13, six
of which — `C45`, `HBE`, `SSwitch`, `Fat`, `Voice`, `Saturation` — do not exist on
the clean channel. Same physical amp, adjacent in the menu, nothing shared.

**And legacy amps still share almost nothing with each other.** Across 18 of them
the parameters common to *all* are `Bass`, `ChVol` and `Treble` — three. Adding
four more amps to the sample did not add a fourth.

## 18. The model id is neither the menu name nor a predictable shape

Two separate traps, and both make a "which models do I have?" report wrong in the
quiet direction — it says *missing* when you hold the model.

**The id is not the display name.** Thirteen confirmed cases share no text with the
menu entry: "3 OSC Synth" is `HD2_SynthSubtractiveStereo`, "Dynamic Hall" is
`VIC_ReverbRotatingStereo`, "Bleat Chop Trem" is
`HD2_TremoloPatternStereo`, "Tesselator" is `VIC_DelayStutterEditStereo`, "Poly
Detune" is `L6SPB_PolyChorus`. The id tends to name the mechanism and the menu
the feel — a pattern you can notice and cannot extrapolate.
`docs/MODEL-NAME-MAP.md` has the full list and how to establish a mapping that
holds; the short version is to place blocks in a known order and read the mapping
off the slot positions.

**The id shape is not `PREFIX_Name`.** `EuclideanDelayStereo_Victoria` puts its
generation marker in a suffix with no prefix at all; `TapeEater` has neither. See
the id-shape table in `docs/FORMAT.md`. `tools/mine-catalogue.js` used to anchor
its family match to the start of the stripped id and filed 20 models under "Other
FX" as a result, 17 of them wrongly — including every `DL4…` delay and every
`VIC_DynPlate…` reverb.

Also, the **Model List goes stale**: a device on newer firmware has models the
published list does not mention, so an id you cannot match may be a renamed model
*or* a new one. The file does not tell you which.

## 19. A tool that walks a corpus must walk subdirectories

`mine-catalogue.js` used a flat `readdirSync`, so a corpus organised with a
per-firmware subfolder beside the top-level exports was mined at 76 files when it
held 110, and catalogued 249 models of 318. Nothing in the output said anything
had been skipped — the counts looked plausible, which is what let it survive.

If you organise a corpus into subfolders, check that every tool reading it
recurses. The symptom is a model you know you exported being absent from a
report, which reads as an export problem rather than a tool one.

**This advice sat here for weeks while only `mine-catalogue.js` followed it.**
Every other tool kept its flat `readdirSync`, and on a 113-file corpus split
across two per-firmware subfolders they all reported on the 75 top-level files
and said nothing about the other 38. What that cost, measured:

- `validate-presets.js` reported **two models as UNKNOWN** that were in the
  corpus all along, because they appear only in a subfolder. Point it at the
  subfolder instead and the error moves to three *other* models. A genuine typo
  in a model id and a corpus blind spot produce the identical message.
- `check-ranges.js` learned its envelope from 2494 model/param pairs instead of
  3667, so a third of the "outside observed range" warnings were noise.
- `check-structure.js` compared against 33 scopes either way, so that one was
  unaffected — which is the point: nothing told you which tools were degraded.
- Worst of the set, `lib/device-json.js` learns the **float-vs-int rule** with
  its own listing. That is the rule whose failure mode is a watchdog restart,
  and it was being learned from part of the evidence.

All of them now recurse, with one deliberate exception. **`check-firmware-delta.js`
must not**: it keys presets by filename to compare the same preset across two
firmwares, so recursing would collide a top-level name with the same name in a
subfolder — and if you pass a new-export directory that sits *inside* your
corpus, the identical files appear on both sides, every comparison matches, and
it reports "no change" having compared a firmware against itself. It now refuses
that invocation rather than answering it.

The same function then needed three more rounds, each from a model id that had not
existed in the corpus when the previous round was written. Worth listing, because
each is a different way to get id parsing wrong:

1. **A fixed prefix list** missed `L6SPB_`, and anchoring the family match to the
   start of the stripped id filed 20 models under "Other FX", 17 wrongly.
2. **A blanket `^[A-Za-z0-9]+_` strip** turned `Warble_Matic` into `Matic`.
3. **A shape test for the trailing marker** (`_[A-Z][a-z]+$`) ate `_Matic` as
   readily as `_Victoria`.
4. **Case-insensitive matching**, added so that "Overdrive" would match `Drive`,
   made upper-case `EQ` match the "eq" inside `FrequencyShifter` and filed a
   legacy frequency shifter under EQ/Filter/Wah. Acronyms need a case-sensitive
   pass; words need a folded one.

The pattern across all four: **every one looked correct against the corpus at the
time and was falsified by the next export.** A categoriser over an open vocabulary
is not a thing you write once. The cheap defence is to assert that the fallback
bucket is *empty* after a run, so a new id that nothing matches is a failure
rather than a quiet default.

## 20. A legacy model's prefix predicts its parameter shape

Legacy effects carry the modeller they came from: `DL4`, `MM4`, `FM4`, `DM4`,
`M13`. That marker is worth more than it looks, because it predicts the parameter
set and not just the family.

Three legacy distortions, picked to be as unalike as that section offers, came back
with **no parameters in common at all** — not even `Level`:

| model | parameters |
|---|---|
| `HD2_DM4Overdrive` (DOD 250) | `Bass`, `Drive`, `Mid`, `Output`, `Treble` |
| `HD2_DM4FacialFuzz` (Fuzz Face) | `Bass`, `Drive`, `Mid`, `Output`, `Treble` |
| `KillerZ` (BOSS Metal Zone) | `Contour`, `Dist`, `Gain`, `Mid Amt`, `Mid Freq`, `Smart` |

The first two are **parameter-identical** despite modelling completely different
pedals, because both are `DM4` models. The third has **no prefix at all** and is a
different generation. So within a marker the family is uniform and inferable;
across markers it is not.

The `FM4`/`MM4` families likewise share `Level`, `Mix`, and on anything
speed-based `Speed` plus `SyncSelect1`/`TempoSync1`. Two of them — `Warble_Matic`
and `SampleAndHold` — have *identical* parameter sets while being different
effects.

And legacy compressors are all two parameters that each name the second one
differently: `Level`+`Sustain`, `Level`+`Amount`, `Level`+`Thresh`. Same shape,
three names — see section 11.

## 21. A builder ignores an option it does not know, and says nothing

Every factory in `lib/builders.js` takes a free-form options object, so a
mistyped or unsupported option is accepted and dropped. `v(o.x ?? d)` with no
second argument writes a static value; nothing in the file records that a
`xSnaps` was offered and refused. The preset is perfectly valid, so
`validate-presets`, `check-structure` and `check-ranges` all pass it.

**How it actually bit.** A patch moved from the Mark IV (`ampCaliIV`) to the
Mark IIC+ (`ampCali2CPlus`) and kept its options. Section 11 covers why the
option names stop matching — the two models spell the same graphic-EQ bands
differently — but the consequence is the point here:

| | Mark IV | Mark IIC+ |
|---|---|---|
| band names | `'80Hz'` `'240Hz'` `'750Hz'` `'2200Hz'` `'6600Hz'` | `'80 Hz'` `'240 Hz'` `'750 Hz'` `'2_2 KHz'` `'6_6 KHz'` |
| took snapshot arrays | yes | **no** |

The 750 Hz scoop was then frozen at one value across all five snapshots while
the builder's comments *and* the preset's own on-device info text both said it
moved per snapshot. What that sounded like, played: three snapshots that should
have been a tight scooped riff, a darker verse and a full chorus were separated
by nothing but a drive knob, and the player's report was that they "are quite
similar" — which is a tone complaint, not a bug report. **This class of defect
arrives as taste feedback.**

**Two defences, and you want both.**

*Make snapshot support the default.* Pass `o.<name>Snaps` as the second
argument of every `v()` in every factory. It is additive — with no `*Snaps`
passed, the second argument is `undefined` and the output is byte-identical,
which is worth proving rather than assuming: 149 calls across 38 factories
changed here, and 22 presets plus 3 examples rebuilt byte-for-byte. The device
agrees that this is general. Across a 113-file corpus, **111 distinct
parameters appear carrying a `snapshots` array** — including EQ band gains,
`LowCut`, `HighCut`, `Sag` and `Hype` — so there is no per-parameter whitelist
to respect.

There is exactly one real exception, and it is the device's: **input blocks hold
no per-snapshot state.** 0 of 231 input parameters in that corpus carry a
`snapshots` array, 129 of them `InputInst1` — so the input's own noise gate
cannot be made per-snapshot in place, and a patch that needs per-snapshot
gating needs a `gate()` block. `splitY`'s balances and `join`'s pans and levels
were held back here too, on the grounds that moving them slides the stereo
image. That is a rule about how to **voice** a patch (PATCH-DESIGN.md), not
about what the block can store, and the amps could always move their Level
anyway — so withholding the capability enforced nothing and only hid which
blocks were deliberate. They take `*Snaps` now.

*Then check the output.* `assertSnapsReached(block, opts, label)` throws if a
`*Snaps` option did not land:

```js
const AMP = { leadDriveSnaps: [...], eq750Snaps: [...] };   // name it
const blk = ampCali2CPlus(0, 5, null, AMP);
assertSnapsReached(blk, AMP, 'my patch amp');               // then prove it
```

It matches by **value, not by name** — the option is `eq750Snaps` and the
parameter is `'750 Hz'`, and the mapping between them is exactly what gets
lost. Matches are consumed, so two options carrying the same array need two
parameters moving; an identical array cannot mask a dropped option.

Checking the output is the only reliable test, because a dropped option leaves
no trace at the input. The same reasoning is why `check-reproducible.js` exists
— see section 22.

### 21a. ...and the sweep that fixed it could not see a third of the factories

The defence above was applied as a sweep over `v(o.x ?? d)` call sites. It was
blind to every factory that does not read its options that way, and said nothing
about them — so **eleven options on eight factories stayed frozen** while the
section above claimed they were fixed:

| How the factory reads its options | What the sweep saw |
|---|---|
| `v(o.x ?? d)` — 38 factories | rewritten, as documented |
| `(pos, en, { x = d } = {})` — destructured | **invisible**: `gate`, `comp`, `scream808`, `minotaur`, `dm4Comp`, `polyDowntune`, `volPedal` |
| `const d = { ...DEFAULTS[name], ...o }` then `v(d.x)` | **invisible**: `cab`, all six options |

A destructured argument is a worse failure than the one in section 21, because
it is not ignored: `{ threshold = -59.6 }` accepts the value and drops only the
snapshot array, so the patch is right in every respect except the one that was
asked for. And nothing could catch it — every check here asks whether what was
written is correct, and a parameter that **cannot** move writes a perfectly
correct static value. `assertSnapsReached` only fires when a builder asks for a
snapshot array, so it can never fire for an option nobody is able to pass.

`tools/check-snaps.js` asks the question the other way round, of the source
rather than the output. For every block factory, an option that sets a parameter
must also read its `Snaps` sibling, or be named in a `FROZEN` table with its
reason. **That table of exceptions is the real deliverable**: it is the
difference between a frozen parameter and a forgotten one, and it is the thing a
sweep cannot write for you.

Two things to copy if you write your own:

- **Resolve aliases.** The first version knew only `o.x`, reported `cab()` as
  having a single option and said nothing about the six that could not move. A
  lint with its own blind spot is worse than no lint, because it reads as a
  pass. `cab()` was then rewritten to read `o.x ?? d.x` rather than merge the
  two, so its options are visible in the source as well as settable.
- **Strip comments first.** A comment inside `cab()` mentioning `o.x` came back
  as an option named `x`.

The companion rule is about typing rather than capability. A snapshot array is
learned as `MODEL|PARAM|snapshots`, separately from `MODEL|PARAM|value` (section
1a), so a parameter whose value the corpus has observed and whose snapshots it
has not falls through to the float default **on the array alone** — half the
parameter typed from evidence, half of it guessed, which is how an int-typed
field acquires a decimal point. Measured across a 113-preset corpus: 500
parameters carry both a value and a snapshot array, and **0** render the two
differently. Rule 2 of `check-snaps.js` holds every parameter you write to that,
including the ones nobody has snapshotted yet.

## 22. Nothing checks that a shipped preset still matches its builder

Every other check reads a `.hsp` and asks whether it is well formed. None of
them asks whether the file you are about to load is still what its build script
produces today. It drifts both ways: a builder gains a parameter and the file is
left behind, or a file is hand-edited and the builder never hears about it.
Neither leaves a trace, because the stale file is valid.

`tools/check-reproducible.js` rebuilds and byte-compares. The first time it ran
on a 22-preset set, **8 did not match**:

- seven carried `"CabIdx": -1.0` where the device writes a bare `-1` (39/39 in
  the corpus) — a stale number format from before the corpus was read
  recursively, section 19. The builders were right and the files were old.
- the eighth had a **footswitch assignment in the file that its builder never
  wrote**: the volume block's bypass sat on the toe switch in the shipped
  preset, and the script passed no source at all. It had never once reproduced
  the preset it claims to build, and the mismatch was in the first commit.

Both directions are in that one result, which is why the tool reports a
difference rather than picking a winner. A drifted file is either stale, in
which case keep the rebuild, or it holds something the builder does not write,
in which case the **builder** is what needs fixing.

## 25. A checker audits what it can see, and a frozen parameter is invisible

`check-snaps.js` verifies that every factory OPTION can carry a per-snapshot
value. It cannot verify a parameter that has no option, because there is no
option to report — and every other check in this toolkit asks whether the value
written is well formed, which a value nobody can change passes perfectly.

So `Master` — the POWER AMP, not a volume — sat hard-coded at `v(1.0)` in
seven amp factories. A wide-open power stage saturates on its own whatever the
preamp is doing and whichever channel is selected, which is why a patch's clean
snapshots broke up with the preamp at 2.2 out of 10. The same fault had been
found and fixed once inside a single patch three weeks earlier and could not
transfer, because there was nothing to pass.

`tools/check-exposure.js` closes it: **every parameter a factory writes is
either settable, or declared frozen with a reason.** Two design points earned
the rest of their keep immediately:

- **the reason is the deliverable.** A table of names with no reasons trains
  everyone to rubber-stamp the next addition. The bar is one of three things —
  it is not a user control; it is an enum whose index-to-meaning mapping is not
  documented anywhere checkable; or it is a voicing decision deliberately the
  same in every patch, and the reason says why. *"I did not need to change it"*
  is not a reason. A declaration matching nothing is also a failure, so the
  table cannot rot.
- **the advisory is where the finds come from.** A declared-frozen value
  sitting at the TOP or BOTTOM of what the device has ever been observed to use
  for that model is reported for review. That is the bug's exact shape: not a
  malformed value, but a voicing decision pinned at an extreme and never
  revisited. It caught a second power amp (`MasterVol`) pinned at maximum on a
  *clean* amp, a tape delay's `Headroom` pinned at its minimum so the tape
  saturated as early as possible, and a wildcard declaration whose stated
  reason described only one of its two matches — which is worse than no
  declaration, because it reads as considered.

If a patch misbehaves in a way its exposed options cannot explain, grep the
factory for `v(` calls with no `o.` in them.

## 24. A verifier that takes a hand-written list does not verify the list

`check-reproducible.js` held an array of the builders to run. A new builder was
added without being added to that array, and the run reported *"all 28 presets
are byte-identical to what their builders write"* while covering 27: a preset
that nothing rewrote is identical to itself, so a before/after hash comparison
**cannot see** it. Unchanged is not the same as verified.

Three changes, and the second is the general one:

1. Builders are **discovered** from the directory instead of listed.
2. A preset that no builder wrote is reported as `UNBUILT` and fails, which
   catches the same gap from the other end — including the case where discovery
   itself misses something. Hand-edited presets go in `NEVER_BUILT` with a
   reason, so the exception is declared rather than silent.
3. The summary line counts what was **verified**, not how many files were
   looked at. The first version of that count said "all 28" while 8 of them
   were declared hand-edited and had been skipped.

Discovery has one sharp edge worth knowing: the script now *executes* what it
finds. The first run duly executed a cloud-sync conflict copy of a builder — a
weeks-old snapshot — which overwrote 19 generated files with stale output. Any
glob that feeds an `execFileSync` needs the same conflict-copy filter the file
walkers already have.

## 26. A key that is coarser than the data silently merges two things

Same family as 24 and 25, one level down: not a missing check but a lookup
keyed on the wrong grain.

Two reporting bugs appeared on the same preset the moment a flow held two
independent subpaths — a guitar chain on Path 2A and a vocal chain on Path 2B:

- An inputs map keyed by **flow** labelled the guitar's post-effects chain with
  the mic jack found one subpath below it.
- A block-name disambiguator that appended `(Path <flow>)` produced *two*
  headings reading `Parametric EQ (Path 2)`, and rendered the guitar's note
  under the vocal's block as well.

Both ran clean for months, because until then every preset had at most one
input per flow and no repeated display name within one. The data was always
per-subpath; the key was per-flow, and a coarse key does not error — it picks
one and throws the other away.

Two things that help:

- **Key on the grain the file uses.** `path` exists on every block; use it.
- **Escalate a disambiguator only as far as needed** — bare name, then path
  number, then subpath letter. Always printing the finest form churns every
  existing key; never printing it merges two blocks into one.

See [FORMAT.md](FORMAT.md#an-input-or-output-belongs-to-a-subpath-not-to-a-flow)
for what the file actually holds.

## 27. A unit is inferred, and a wrong one fails silently

The file stores bare numbers
([FORMAT.md](FORMAT.md#the-file-does-not-store-units)), so a tool that shows a
value to a person has to decide what it is. Get that wrong and nothing
complains: the number appears with a plausible suffix beside it and reads as
finished work. Four that ran for months in a generator of mine, found by eye
and not by any check:

| Printed | Actually |
|---|---|
| `BitDepth` **400 %** | 4 bits — the percentage rule matched the "Depth" in the name |
| `HighCutSlope` **3 Hz** | the filter order — the frequency rule matched the "HighCut" |
| delay `Time` **0.25** | 250 ms, left unlabelled because nothing had measured it |
| `80 Hz` **60.0** | +6 dB on a graphic EQ band, read as a knob at 60 |

The pattern is the same every time: **a parameter NAME is a weak witness and a
measured RANGE is a strong one.** So:

- **Infer from the range first.** Anything that never leaves 0 … 1.5 across the
  corpus is a knob, whatever it is called. That one rule settles most of a
  catalogue — and it is what keeps `Decay` right on both the legacy reverbs
  (a knob) and the dynamic ones (seconds).
- **Gate every name rule on the measurement that justifies it**, in the code,
  not in a comment: `name matches && corpus max ≤ 1.5` for a percentage,
  `&& !(all integers && max ≤ 8)` for a frequency. The gate is what tells
  `Depth` from `BitDepth` without a hand-written list of exceptions.
- **Check the family, not just the range.** "Every `Time` in the corpus is on a
  delay" is the claim the ms label rests on. A firmware update that puts `Time`
  on something else does not make the label wrong *yet* — it makes it
  unjustified, and that is worth being told.
- **An exact-name list leaks.** Mine was `^(Level|Gain|Threshold|…)$`, which
  missed `HighShelfGain`, `Dry Level`, `EQLevel`, `OpenThreshold` and the
  output block's lower-case `gain` — the single number that sets how loud a
  patch is. A suffix rule plus the range gate caught all ten.
- **Write the checker, not the resolve.** Each case above was decided by one
  measurement; a checker that re-measures all of them on every run is the only
  thing that stops the next tidy-up quietly undoing one.

## 23. Windows-specific, if you are working there

- **Clone with LF.** Git for Windows sets `core.autocrlf=true` in its *system*
  config, so a default clone rewrites shell scripts to CRLF and they then fail
  with `bad interpreter: /bin/bash^M`. This repo ships a `.gitattributes`
  pinning `eol=lf`, which overrides that per-repo.
- **Normalise line endings before concluding two copies differ.** A CRLF-vs-LF
  checkout makes nearly every file look modified. It is noise, and it hides real
  divergence.
- **Do not keep a git repo inside a cloud-sync folder.** Sync clients can skip
  or mangle `.git`, leaving the files intact and the repository gone.
