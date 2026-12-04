# Building a patch for a specific song

A patch for a named song has a right answer that exists outside your ears: the
rig that was actually used. This document is about finding it, mapping it onto
models, and deviating from it on purpose rather than by accident.

It exists because the alternative does not work. Picking models by instinct and
then tuning by ear produces patches that sound fine and are wrong in ways you
cannot hear from inside the patch — and the corrections are usually one model
away, already installed.

## The failure this prevents

Two patches in the author's own set, both built by choosing a model whose name
sounded right:

| Patch | Model used | What the record used | What was available all along |
|---|---|---|---|
| Enter Sandman | `HD2_AmpCaliIVR1` — Mesa Mark **IV** | Mesa Mark **IIC+** | `Agoura_AmpCali2CPlus` |
| Voodoo Child | `HD2_DistBallisticFuzzMono` — "Ballistic Fuzz" | Dallas Arbiter **Fuzz Face** | `HD2_DistArbitratorFuzzMono` |

"Ballistic Fuzz" is Line 6's model of a **Euthymia ICBM**: a modern boutique
fuzz with a tone control the Fuzz Face does not have. Nothing about the name
says so. Nothing in the file says so. The patch sounded good, and the fuzz was
the wrong circuit for a 1968 record.

## Step 1 — find the documented rig

Search for the song plus "guitar gear", "rig", "tone breakdown". Gear
journalism and artist-rig sites are the realistic sources; session
documentation almost never exists.

**Treat attribution carefully, because the sources do.** The better ones label
their own guesses — "most likely", "you can assume", "not entirely confirmed" —
and that labelling is the most valuable thing on the page. Carry it forward
instead of laundering it into fact. Three grades worth distinguishing:

- **Interview-backed.** The player said it. Rare and worth building on.
- **Stated as fact, unsourced.** Common. Usually right about amps, less reliable
  about which guitar played which track.
- **Inferred from a pedalboard photo.** "He had one at the time" is not "he used
  it on this song."

What you want, in order: the amp(s), the cab, the pedals, **how they were
connected**, and the pickup position. Routing is often the signature — the
Boss CE-1 on *By the Way* was used as a preamp *and as the splitter feeding two
Marshalls*, which is more characteristic of those tones than any single pedal.

## Step 2 — map it through Line 6's own "Based on" column

Line 6 publishes a model list with a **Based on** column covering all ~490
models. That column is authoritative and is the only reliable way to go from
hardware to model. Do not go from the model name.

```bash
node tools/model-lookup.js fuzz face
node tools/model-lookup.js "super bass"
node tools/model-lookup.js --list        # everything, as TSV
```

Names that mislead, all confirmed from that column:

| Model name | What you would guess | What it actually models |
|---|---|---|
| Ballistic Fuzz | a Fuzz Face | Euthymia ICBM |
| Arbitrator Fuzz | something generic | Arbiter Fuzz Face |
| Brit Jujube | nothing in particular | Marshall Silver Jubilee |
| Brit MegaBass | a bass rig | Marshall Super Bass 1992 |
| Triangle Fuzz | a shape | Electro-Harmonix Big Muff Pi |
| Bighorn Fuzz | a different shape | '73 Ram's Head Big Muff Pi |
| 70s Chorus | a generic chorus | BOSS CE-1 Chorus Ensemble |
| Courtesan Flange | nothing in particular | EHX Deluxe Electric Mistress |
| Jazz Rivet 120 | a jazz amp | Roland JC-120 |

The lookup returns **display names**. The id written into a `.hsp` is a separate
namespace — see [MODEL-NAME-MAP.md](MODEL-NAME-MAP.md) — so confirm the id
against your own corpus with `tools/mine-catalogue.js` before building.

## Step 3 — expect gear that is not modelled at all

Plenty of famous equipment has no model. Checked against all 492 rows: there is
no Marshall Major, no Fender Vibroverb, no Marshall ShredMaster, no Fender
Eighty-Five, no Ibanez WH-10.

When that happens, say so in the builder and name the substitute:

```js
/* NO MARSHALL MAJOR MODEL EXISTS. Brit SL100 (Super Lead '67-'71) is the
 * closest thing in the device: same plexi-era preamp family, wrong output
 * stage. The Major's extra headroom is approximated by keeping NormDrv modest
 * rather than by winding drive up. */
```

A substitution recorded like that stays reviewable. An unrecorded one becomes
indistinguishable from a mistake six months later — which is exactly how the
Mark IV above survived.

## Step 4 — deviate deliberately, and write down why

Three things force deviation every time:

1. **Your guitar is not the guitar on the record.** Published settings almost
   always assume a single coil. A humbucker inverts drive, treble and low-shelf
   direction — see [PATCH-DESIGN.md](PATCH-DESIGN.md). The record tells you
   which *models*; it does not tell you your knob positions.
2. **Mono-only models cannot sit after a split.** If the documented chain has a
   pedal after the amps and only a stereo model exists — or vice versa — one of
   the two has to move. Prefer the right pedal in the wrong place over the wrong
   pedal in the right place: the circuit is more audible than the position.
3. **A studio tone is usually not one amp.** Layered takes, re-amping, and mix
   EQ you cannot reproduce in a preset. A faithful single-amp copy can sound
   thinner than the record and read as wrong.

## Research also takes blocks AWAY, and that is harder to accept

The worked examples above all *correct* a model. The more uncomfortable result
is the one that removes something.

Steppenwolf's "Born to Be Wild" is the clean case. The player says, in his own
interviews, that it is a Fender Esquire into a Fender Concert with everything
on ten, and that the engineers asked him to turn it down because it was too
distorted. No pedal. So the faithful patch is one amp and nothing in front of
it — and because that amp has **no master volume**, the distortion is the whole
amp clipping, which means the modelled power-amp parameter stays wide open and
the amp's own volume knob does the pushing. Winding the preamp up with the
master backed off is a different decade's distortion.

Two things to take from it:

- **An empty block position can be the finding.** Leave it empty and say so in
  the builder, or the next person "fixes" the patch by adding the drive pedal
  the record does not have. A comment in the gap is the cheapest possible
  defence.
- **Tone-guide pages are not sources, and they will contradict the player.**
  For this song they recommend a Gibson SG into a Marshall. They are modern
  how-to-get-close articles, and an interview outranks them — which is only
  obvious once you have checked both.

The flip side: when the player's own words name the substitute, take it. Monarch
describes his Concert as "a Super Reverb without the reverb" with four ten-inch
speakers. There is no Concert model in the device, and that sentence is what
makes the Super Reverb model the right stand-in rather than a guess — same
circuit family, same speaker complement, named by the person who played it.

## When nothing is documented: the device is the anchor

Sometimes the research simply fails. For Iron Maiden's *Fear of the Dark* (1992)
there is no interview from the period, no studio-gear feature, and the gear
sites that discuss it **contradict each other** — one says the album used
JCM900s, another a JCM800 2203, neither citing anything. That is a common
outcome, and "pick the one that sounds right" is how the Mark IV mistake at the
top of this page happened.

Two things to do instead.

**Let the device break a tie between unsourced claims — and label it as what it
is.** There is no JCM900 model at all, so one of the two candidates cannot be
built without inventing a parameter set; the 2203 exists and is the
better-attested claim. That is a *practical* tiebreak, not evidence, and the
builder has to say so, or six months later it reads as a researched fact.

**Mine the factory presets for the model you land on.** A factory preset is
device-written evidence about how its own amp behaves, and it is free:

```bash
node tools/mine-catalogue.js        # which presets carry which models
```

For that patch it answered the hardest question in the build. A JCM800 2203 has
no clean channel, and the song opens with a clean arpeggio. Line 6's own
`Abe Linkin` preset uses that exact model with a "Cleanish" snapshot, and the
mechanism is not the obvious one: the **low-sensitivity input**, the power amp
**wide open**, the preamp barely moved, and makeup level afterwards. Copying
that beats inventing a clean, and it is checkable — a claim can read the factory
file at verify time and compare, so "these values are theirs, not mine" stays
true rather than becoming a comment nobody rechecks.

The same preset turned out to hold the only instance of the period-correct
cabinet too, which settled the mic and its placement. **Check whether the amp
and cab you chose already appear together somewhere in the corpus** before
placing a mic by taste.

One warning from that build: the project's own defaults are not the corpus. A
comment there claimed the cab placement departed from "the corpus values" when
it was actually departing from this repo's `CAB_DEFAULTS` table — the real
device values were different, and the range checker caught it. Compare against
the export, not against your own table.

## Step 5 — put the sources in the builder

The builder is where the reasoning has to live, because it is the only file that
travels with the patch:

```js
/* THE RIG ON THE RECORD                       WHAT THIS PATCH USES
 *   1960 Fender Custom Telecaster, bridge      a Les Paul -- see VOICING
 *   Boss CE-1 Chorus Ensemble                  70s Chorus      EXACT
 *   Marshall Major, 200W                       Brit SL100      substitute
 *   Marshall Super Bass, 100W                  Brit MegaBass   EXACT
 *   EHX Deluxe Electric Mistress (bridge)      Courtesan Flange EXACT
 *   EHX Big Muff Pi (solo)                     Triangle Fuzz   EXACT
 */
```

Then put the deviations in the preset's `info` text as well, so they are
readable on the device by whoever is standing in front of it — including you,
two years later, wondering why the flanger is after the amps.

## What this does not fix

Research gets the equipment right. It does not get the *performance* right, and
for some songs that is most of the sound: the "Can't Stop" riff is a hard pick
attack with nearly everything muted, and no amount of model-matching
substitutes for that. When a patch sounds wrong and the models are right, the
answer is usually in the right hand.
