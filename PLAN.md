# Telogen — project plan

Dec 21, 2026 · @Srotosshini

## Concept

*Telogen* is a webcam mirror in which the viewer’s body slowly thins while their hair starts to fall: weight loss and hair loss arriving together, as they can for people on GLP-1 drugs.

**One line:** A mirror that gives you what you wanted and quietly takes something you didn’t agree to.

**Artist statement (draft):** GLP-1 drugs promise a smaller body. For some users, around three months in, hair begins to fall. Research has counted how often this happens, but no study found so far has asked how it feels. *Telogen* puts the viewer inside that gap, in real time, with their own body.

**What the viewer should feel, in order**

1. Recognition: it’s me, it’s a mirror.
2. Quiet satisfaction: I’m getting slimmer.
3. Unease: something is leaving me.
4. Relief: when they step away and return, it grows back. Telogen effluvium is usually temporary, and the piece says so.

The tone is calm and intimate, never horror. No gore, no bald-head shock image, no before/after framing.

**Why ML is essential, not decorative.** The segmentation model decides, frame by frame, what counts as “you” and what is background. That is the material the piece edits: it reshapes the body the model finds and takes hair from the head the model locates. Without ML the piece could not respond to the actual person standing there; with it, every viewer sees their own body changed.

**Title.** Telogen is the resting phase a hair follicle enters before the hair falls out. It names the biology without naming a drug or a brand.

## Research grounding

The piece rests on four facts that are well supported and one gap that is the point of the work. Every number shown on screen comes from this table.

| Claim | Figure | Strength | Source |
| --- | --- | --- | --- |
| GLP-1 drugs raise hair-loss risk | 6.91 vs 5.04 cases per 1,000 person-years (37% higher than SGLT-2 inhibitors) | Strong: large BMJ cohort of adults with type 2 diabetes, July 2026. Shows a link, not a cause | [BMJ study](https://doi.org/10.1136/bmj-2026-100077); [Futura summary](https://www.futura-sciences.com/en/hair-loss-this-possible-side-effect-of-ozempic-and-mounjaro-has-researchers-intrigued_37691/) |
| Absolute risk is low in people with type 2 diabetes | Fewer than 7 in 1,000 users a year diagnosed | Strong | [Futura](https://www.futura-sciences.com/en/heres-why-these-anti-diabetes-drugs-may-raise-the-risk-of-hair-loss_38364/) |
| It is more common in weight-loss trials | About 3 to 5 in 100 people, against 1 in 100 on placebo | Strong: trial results in a 2026 systematic review | [Systematic review, SAGE 2026](https://journals.sagepub.com/doi/10.1177/00368504261444578) |
| The usual type is telogen effluvium, temporary and reversible | Shedding starts about 2 to 3 months after a trigger such as rapid weight loss | Strong | [Systematic review, SAGE 2026](https://journals.sagepub.com/doi/10.1177/00368504261444578); [JCDR 2021](https://jcdr.net/ReadXMLFile.aspx?id=15565) |
| Telogen effluvium affects mood | Higher depression, anxiety and stress scores than matched controls | Moderate: one case-control study, 205 patients | [Eur J Dermatol 2025](https://pubmed.ncbi.nlm.nih.gov/40965527/) |
| The drug itself does not raise suicidality or depression | FDA asked for the warning to be removed, Jan 2026 | Strong | [FDA Drug Safety Communication](https://www.fda.gov/drugs/drug-safety-communications/fda-requests-removal-suicidal-behavior-and-ideation-warning-glucagon-peptide-1-receptor-agonist-glp) |

**The gap.** No study found so far has measured the emotional impact of GLP-1 hair loss specifically. One survey called the psychosocial burden “substantial” without measuring it ([Alharbi et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965749/)).

**Wording rules for anything on screen**

- Say “can”, “often”, “some users”. Never say the drug causes depression.
- Say hair loss is usually temporary. Leaving that out would be inaccurate and needlessly frightening.
- Name no brand. The piece is about a class of drugs and an experience, not a product.

## Experience design

A visit runs about 90 seconds at one week every 3 seconds, then regrows over about 15 seconds. The viewer drives the piece only by being present.

*Diagram: Every visit ends in regrowth, never on loss (viewer journey · 6 states, 1 loop)*

The accent marks the shedding phase, the emotional turn of the piece. Every path, including walking away mid-shed, ends in Regrow.

## System architecture

One ML module reads the camera; everything else reads only its outputs. That keeps the fragile part, segmentation, in one place you can tune or swap.

*Diagram: Segmentation feeds every layer; the timeline decides when (system architecture · 4 modules, 4 render layers)*

`sketch.js` wires the modules together and draws the four layers in order every frame. Vision runs on a 320 px copy of the feed for speed; the layers draw at full resolution.

## Visual, type and sound design

The look is a quiet, slightly faded mirror. The only strong marks on screen are the falling strands.

**Video treatment**

- Mirrored webcam, saturation down to about 20%, a soft vignette and fine film grain, so it reads as a memory rather than a live feed.
- Background comes from a **clean plate**, a frame captured when nobody is in view. This fills the space the body leaves as it narrows, so there are no black holes or smears.

**Body**

- The masked person is scaled horizontally around their own centre line, easing to a maximum of 12% narrower.
- The change is slow enough that viewers notice it only by comparison, not as an animation.

**Strands**

- Each strand is a curved line of 6 to 10 points, 40 to 120 px long and 0.6 to 1.2 px wide, simulated with simple verlet physics so it sways as it falls.
- **Strand colour is sampled from the viewer’s own hair**, the pixels just above the face. Their strands look like theirs, which is what makes the piece personal.
- Landed strands are drawn once into an offscreen pile layer and then stop being simulated. The pile can grow to thousands of strands at no performance cost.

**Type**

- One serif for the research lines (EB Garamond or Cormorant), small, lower left, fading in and out.
- A tiny monospaced week counter in the top right corner: `week 14`.
- Warm off-white text (#EDE6DA) at 85% opacity. No bold, no colour, no icons.

**Sound (optional, off by default)**

- Low room tone, plus a very soft dry rustle when a cluster of strands lands.
- Built with Tone.js and toggled with the M key. Sound has to work muted, because portfolio visitors usually watch with sound off.

**Idle screen.** With nobody detected, the empty room shows a single line: *stand here*.

## Ethics, privacy and care

The piece handles people’s bodies and a health topic, so these rules are part of the design, not an afterthought.

**Privacy**

- All ML runs in the browser. No frame is stored, uploaded or logged. This is stated on the start screen in one line and in the README.
- No in-app recording. Demo footage is filmed only of you or of people who agreed on camera.

**Framing**

- Not anti-drug and not about weight as a flaw. The case study acknowledges that GLP-1 drugs help many people; the piece is about one cost nobody has measured.
- No before/after imagery, no numbers on the body, no scale or BMI.

**Inclusive by default**

- Strands spawn from the top of the person’s silhouette, not only from detected hair. The piece therefore works for viewers wearing a hijab, a cap or a turban, and for bald viewers. Their strands simply take the colour of whatever is there.
- Test segmentation across skin tones, hair textures (straight, curly, coily, braided), glasses and wheelchair height before calling it done.

**Viewer care**

- Every session ends in regrowth, never on loss.
- The about page carries one plain line: if hair loss or low mood is affecting you, talk to a doctor.

## Build plan

Eight stages, about 12 to 15 working days in total. Each stage ends with a test you can run yourself before moving on to the next. The riskiest stage, segmentation, comes first.

| # | Stage | Build | Done when | Days |
| --- | --- | --- | --- | --- |
| 0 | Setup | Repo, p5.js and ml5.js loaded with pinned versions, local server, auto-deploy to GitHub Pages (camera access needs HTTPS) | A blank sketch loads from the live URL | 0.5 |
| 1 | Camera and mask | Mirrored webcam, ml5 body segmentation, mask smoothed across frames | The mask holds steady on you at 24 fps or more, in normal room light | 2 |
| 2 | Clean plate and narrowing | Capture the empty background; draw the masked person scaled horizontally over it | At 12% narrower there are no visible holes or ghosting | 2 |
| 3 | Head and strands | ml5 FaceMesh for the head top, falling back to the mask’s top edge; verlet strands; offscreen pile layer | 2,000 strands on screen and fps stays at 24 or more | 3 |
| 4 | Timeline | State machine with debug keys to skip time and show the current state | Every transition fires correctly, including when someone leaves mid-session | 1.5 |
| 5 | Text and sound | Research lines at their milestones; optional Tone.js layer | Each line appears once, at the right week, and is easy to read over the video | 1.5 |
| 6 | Test and polish | Lighting, several viewers, inclusion checklist from the ethics section, colour grade, type | Five different people try it without explanation and get the idea | 2 |
| 7 | Package | Demo video, case study, README | Portfolio page live with video, live link and write-up | 2 |

**Keys for development:** D toggles a debug overlay (fps, state, week, strand count, mask preview); T speeds time up 10x; R resets; M toggles sound. Keep D and T in the final build, hidden, so you can demo quickly.

## Risks and fallbacks

The two most likely problems are a flickering mask and visitors without a webcam. Both have fallbacks planned in from the start.

| Risk | Fallback |
| --- | --- |
| Mask flickers in low or uneven light | Blend each mask with the previous one (about 0.6 weight); raise the mask threshold; add a lighting note on the start screen |
| FaceMesh loses the face when the viewer turns | Use the top edge of the body mask as the head position |
| Frame rate drops on older laptops | Run segmentation on a 320 px frame; cap live strands at 2,500; landed strands go to the pile layer |
| ml5 API differs from tutorials (version 1.x changed several calls) | Pin the version; check the current ml5 docs before stage 1 |
| Visitor has no webcam or denies permission | Play the demo video in the same frame, with a “try it live” button |
| Several people in frame | Follow only the largest person in the mask |
| The piece reads as body-shaming | Have two people who weren’t involved read the copy and try the piece before launch |
| Someone stands still too long | Cap the timeline at the peak, then slowly regrow even while they stay |

## Portfolio packaging

Most visitors will see the video, not the live piece, so the video does most of the work. The case study then explains the thinking and the engineering.

**Hero video (20 to 30 s, silent-friendly)**

1. A person steps into frame; the mirror wakes.
2. Time sped up: the body narrows, then the first strands fall.
3. The pile grows; one research line appears on screen.
4. They step away, and the pile fades into regrowth.
5. End card: *Telogen*, your name, year.

Film a real person with a camera aimed at the screen as well as a screen recording. Seeing someone standing in front of it is what proves it is interactive.

**Case study page**

1. Hook: the video plus one line.
2. The gap: the research table, shortened to three facts.
3. The piece: stills of each phase.
4. How it works: the architecture diagram from this plan.
5. Design decisions: clean plate, sampled strand colour, inclusive strand spawning, always ending in regrowth.
6. Ethics: on-device processing and wording rules.
7. What I learned, plus a link to the live piece and the GitHub repo.

**For game-dev applications.** Name the engineering plainly: a real-time state machine, a particle system with physics, an offscreen render layer, and a frame budget held at 24 fps or more. These are game-engine skills, shown in an art piece.

## Kickoff prompt

Paste this at the start of a build session, together with this doc (kept in the repo as `PLAN.md`) so it can be referred back to.

```
We're building "Telogen", a p5.js + ml5.js webcam artwork. The full plan is
in PLAN.md. Read it first, then work through the Build plan one stage at a
time. After each stage, stop, tell me how to test it against that stage's
"Done when" line, and wait for my go-ahead.

Before stage 1, check the current ml5.js docs for bodySegmentation and
faceMesh: v1.x APIs differ from older tutorials. Pin exact library versions.

Architecture (keep these as separate files/modules):
- camera.js: mirrored webcam capture, clean-plate capture
- vision.js: segmentation (320px input, temporally smoothed mask) and
  faceMesh, exposing { present, mask, bodyBox, headTop, hairColor }
- timeline.js: state machine IDLE -> ARRIVE -> GAIN -> SHED -> PEAK ->
  REGROW -> IDLE, driven by presence; 1 week = 3 s; debug skip
- body.js: draws the clean plate, then the masked person scaled
  horizontally around their centre (max 12%, eased)
- strands.js: verlet strand particles spawned from headTop (fallback: top of
  the mask), coloured from hairColor; landed strands baked into an offscreen
  pile buffer; cap 2,500 live strands
- overlay.js: research text lines at their weeks, week counter, debug overlay
- sound.js: optional Tone.js layer, off by default
- sketch.js: wires everything together

Rules:
- Never store, upload or log camera frames.
- Hold 24 fps or more on a mid-range laptop; show fps in the debug overlay.
- Keys: D debug, T 10x time, R reset, M sound.
- Keep code readable and commented; I'll be presenting how it works.
```
