# The Orb: model notes and launch material (Maxwell's Orb, 2026-11-10 to 11-11)

Design decisions for the Orb model. Every rule below came from Maxwell and is written down precisely here. Keep this as the source for the launch presentation.

## One-line pitch candidates
- "The Orb is your agent's mind, drawn from the truth: every dot is a real token, every wave a real read or write."
- "Watch it think: reads swell it, thinking spins it, writes burst out of it."
- "A Fourier machine fed by your agent's actual activity."

## The model (truth only, no decoration)
1. **One orb, one fluid, one motion.** Both colours are the same fluid and move together; they "go along for the ride".
2. **1 dot = 1 token.** The resting ball is the tokens in context. Scale is like dots.morgaes.is: hundreds of thousands to millions of dots (GPU simulation).
3. **Two colours = where tokens came from.** Cyan #3ddfff = read in; magenta/purple #7f02a2 = written out. The ball's mix is the context's real mix.
4. **Tokens arrive at the tip.** Each real read or write deposits its tokens as dots at the Fourier chain's tip, in its colour. Token count = force. A big read sends a cyan-led wave swirling up the whole orb; a big write sends a magenta one.
5. **Two axes per cycle.**
   - Radial (outward) = input: reads swell the orb and grow it.
   - Tangential (around) = output: thinking and writing push the cycles around.
6. **What a turn looks like.** Cyan swell outward (it reads), then the swirl winds up as it digests (it thinks: output with no deposit), then a magenta burst (it writes). Waiting means no push, so the swirl slows and the orb "holds its breath".
6a. **Separate pure-colour waves that chase and overlap (author's pick).** Each event launches its own wave in the same fluid: reads make a pure cyan wave, writes a pure magenta one, and bursts make a train. Waves add where they meet, so the bulge grows and the colours mix like overlapping retro cyan/magenta lenses; apart, they stay pure. Writing is the around-push, so the magenta waves travel faster, chase the cyan wave, catch it (the lens moment) and pull ahead. Launch line: "watch the write chase the read".
6a+. **Waves go around, like a clock.** A read or write is not an outward pulse. It's a surface wave: a crest that travels around the orb in the chain's direction, so from a side angle you see a hump rolling around the circumference like a clock hand. Tokens set its height and colour; the only radial part is the wave's height.
6a++. **Waves start at the tip and lap the globe.** Each read or write wave is born where the chain's tip is at that moment, then travels around the globe the same way every time, like a clock hand doing a full lap while it fades. It's a genuine, noticeable crest that pushes dots around the globe, but never big enough to blow up the orb: height grows softly with tokens and saturates for huge events. (Briefly considered: a fixed 12 o'clock start meridian; the author chose the tip.)
6a+++. **Vision under test: tokens "on deck" at 12 (toggle `?spawn=deck`).** 12 o'clock is the spawn point. A read or write's tokens gather on deck at 12, shown as a small cluster of their colour, until the chain's tip sweeps past. Then the tip's force pushes them off as the wave, which laps 12→1→…→12. Several events waiting on deck release together as overlapping packets. Compare with the default "spawn at tip now". Launch line candidate: "the tokens wait on deck for the hand to come round."
6c. **Third axis = attention (owner: "makes perfect sense", 11-11; queued after the surface-wave round).** Each file or tool the agent works on maps to a fixed direction on the sphere, from a hash of its path or name only, never content. While it stays on one subject the waves keep rolling on the same great circle (a steady clock). When it switches subject, the rotation plane tilts (precesses) toward the new one, so focused work is a tight steady clock and scattered work weaves waves over the whole ball. Launch line: "you can see when it changes its mind." Lower-ranked alternatives: cached vs fresh tokens rising toward the poles; time as height (already used as depth).
6b. *(earlier idea, kept for the slow story)* **One wave per turn, warming from the tip.** A big read followed by a big thinking period makes one big cyan wave (thinking spins up the cyan just read). As it writes, the same wave speeds up (push ∝ write rate, with drag: steady writing approaches a terminal speed, bursts pulse it, pauses let it coast down) and magenta arriving at the tip rides into it. So the wave warms up from the tip: its leading edge turns magenta first, and it shifts from cyan to magenta as more is written.
7. **Layers are time.** New tokens land in the crust, then drift inward under a very slow central gravity ("a super slow black hole"): crust = recent, mantle = older, core = oldest. Each layer's size = its token count.
8. **The Fourier chain is a driver, not a drawing.** Nested epicycles from the centre, each spinning like a clock hand at its own frequency. Every cycle pushes the fluid (size × speed), so big slow arms make broad flow and small fast arms make ripples. Waves travel and damp like real waves; nothing snaps or fades.
9. **Never frozen, never fake.** While there's context the orb always has a gentle living ripple; only sleep lets the dots settle to the bottom. No decorative particles, streams, flashes or leader lines; every motion traces back to a real event.
10. **Real feeds.** Several sources (a coding session and others) side by side.

## Story beats for a presentation
- Open on a still, settled heap (sleep). The agent wakes: the dots lift into a ball.
- A big read: cyan floods in at the tip and the orb swells.
- It thinks: the chain spins up and the fluid swirls with no new dots.
- It writes: a magenta burst rolls around the orb.
- Time-lapse: an hour of work sinks layer by layer toward the core, the "black hole" of memory.
- Three orbs side by side: three agents, three minds, all drawn from truth.

## Lessons from building it (honest)
- A chain of arms at different speeds can't trace a perfect circle; the fix was to stop making the chain the boundary and make it a driver that pushes a round fluid ball.
- Tests on internal numbers passed while the picture was wrong. Judge on rendered pixels, and look at the frames.
- Real tool events are short, so real waves are brief; strength and linger need tuning against real feeds.

## Builder notes (r9, 2026-11-10)
- Wave packet = a crest band that travels around the swirl axis (clock-hand), born at the chain tip's azimuth/latitude at the event, speed read 0.6 rad/s, write 1.7 rad/s (writes chase, overlap, pull ahead), damped (tau read 30 s, write 14 s). Height saturates by tokens (read up to 7 %, write up to 5 % of R) plus a soft cap of 9 % on the sum; the radial part is only that height.
- Layers still order by age, but the outer shells are packed (ranks above 0.5 map to 0.88-1.0 R) so a fresh patchy deposit never sticks out of a round ball; below that the core is stratified as before.
- Clarification needed and chosen: the chain tip swings like a pendulum through the middle (its azimuth about the axis jumps), so "tip sweeps past 12" is implemented as the tip crossing the 12-6 meridian plane; deck release also times out after 10 s. 12 o'clock = the meridian toward the viewer (+z) in the chain frame.
- Deck mode (?spawn=deck, or the Spawn point selector): queued tokens sit as pinned dots at 12 in the chain frame until release, then join the swirl; 20k tokens make a visibly solid disc (honest, not a glow).
- Headless proof is software GL at a dot cap of 131,072; the silhouette metric is the mean radius of the outer 10 % of dots in 96 equal-area cells, variation = (max - min) / mean.
- (r10) Attention axis: addCall takes a 4th arg, a numeric subject hash (session exporter now emits `subj`, a short hash of the file path or tool name, never the text); the swirl axis slerps to that subject's fixed sphere direction with tau 3 s and the rotation is accumulated incrementally so a switch never jumps the dots. Crests keep the axis they were born on, so each subject's crests lap their own circle (crest latitude clamped to +-0.25 rad, near great circles). The hub exporter does not emit `subj` yet.
- (r10) Crest contrast: body dots are paler/dimmer, crest dots saturated and larger; crest height read up to 8 %, write up to 6.5 %, soft cap 10.5 %.
- (r11) Hard-edged circles: cause was injectFrame placing each deposit in a UNIFORM-density cap (offset = sigma*sqrt(u)) whose home never moved, so it stayed a stamped disc. Now offsets are Gaussian (Rayleigh) and deposits' homes drift by a smooth random walk (fast at birth, decaying over ~1.2 s) so they mix into the fluid. Tint, size and height were already smooth (smoothstep / Gaussian).
- (r12) Tip on the edge: the chain's tip magnitude swings between ~0 and 0.7 of its full reach, so a uniform gain cannot keep it on the shell. Overlay gain kd = visible edge radius in the tip's direction (dots-gpu edgeAt: R, growth, crests) / the tip length (floored at 0.3 R0), and the last arm is stretched to land exactly on the edge. Crests: tau 2.2 s read / 1.8 s write, laps 3.7 s / 1.7 s, height 13 % / 11 % of R with a token curve H(1-exp(-tok/k)), k = 300 / 200 tokens; the hard 1.6 u/s dot-speed cap is gone (first-order drag toward the target, viscosity slider scales it). Tuning sliders (crestH, crestLife, crestSpeed, tokSens, stir, visc, reach) live in the 'Waves (live tuning)' group and ride the URL hash.

## One cause (11-11, e76b5f99)
The chain is the only mover. The swirl is the arms' real, size-weighted angular velocity; crests are born at the tip and travel at the tip's real speed. Chain, crests and dots all turn the same way about one axis, the attention axis, and the chain is truly 3-D, with each arm in its own tilted plane. Real events (token counts, subject) only change the chain. Consequences: all arms turn the same direction (counter-rotating arms cancelled the swirl); magenta no longer chases cyan, since every crest moves at the tip's speed; the swirl holds longer after a burst, so how quickly the orb "holds its breath" is a band time-constant tune.
Lesson: a diagnosis found the chain was only drawn, while the dots moved on their own swirl and scripted waves. "Truth" has to mean one cause.

## Reset (11-11 evening): the target, in the author's words
- "i have yet to see a true dancing dots orb with fourier epicycle forces throughout each layer of the orb."
- "when a burst of tokens comes in, it looks like a colorful glow, not a bunch of particles spawning in and creating a wave."
- "the cycles are massive and moving fast ... but the surface is still. so it isn't clear communication."
So the core is being redesigned as real particle physics: dots with velocity, dancing-dots neighbour forces, particles physically spawning at the tip and pushing waves, and each layer (core, mantle, crust) stirred by its own epicycle(s). Chain motion and fluid motion must visibly match. Design: orb/ORB-PHYSICS-DESIGN.md + storyboard/.
