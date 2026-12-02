# The Orb: physics core design (The Orb, design round 2026-11-11)

This is a design, not a build. It replaces the kinematic dot mover in `lab11/dots-gpu.js` with a true dancing-dots particle system in which the Fourier epicycle chain stirs every layer of the orb.
Storyboard (the target, frame by frame): `storyboard/` next to this file, index in `storyboard/00-README.md`.
Source of truth for the model: `ORB-MODEL-NOTES.md` (same folder). Current code read for reuse: `metta-worktrees/cogent-blob-lab-s18/lab11/{dots-gpu.js, waves.js, chain3d.js, feeds.js}` (read-only; nothing there was edited).

## 0. Headline: a true dancing-dots orb with epicycle forces in every layer

The owner (11-11): "i have yet to see a true dancing dots orb with fourier epicycle forces throughout each layer of the orb."

This design makes the orb a real particle fluid:

- **Every dot is a particle with a position and a velocity**, moved by forces, carrying momentum. It is never eased toward a home. (Today each dot is moved kinematically to `home × target radius`; see §1.)
- **Dancing-dots forces between particles** (dots.morgaes.is: a pull to the centre, a pull to a friend, a push from an enemy) plus a short-range **pressure and viscosity** medium so that a push in one place travels through the neighbours as a wave.
- **The Fourier chain is the only driver, and it acts throughout the volume, layer by layer.** The chain is nested from the nucleus outward, so its core arms physically sit in the core, its mantle arms in the mantle, its crust arms in the crust. Each arm is a paddle: it drags the particles near its segment along with its own velocity. So the core shell swirls with the core epicycle (big, slow), the mantle shell with the mantle epicycle (medium), the crust shell with the crust epicycle (small, fast), each sized by that layer's real token count and turned by that layer's real token rate. Differential rotation between the shells shears the fluid and sends waves within and between layers. The arms are drawn exactly where they push, at the width they push.
- **Tokens spawn as particles at the tip with velocity.** A read is a fountain of cyan particles fired from the tip into the ball; a write is a jet of magenta particles fired along the tip's motion. The arriving particles push the fluid they land in; the pressure pulse runs around the shell as a visible crest. Nothing is tinted, stamped or scripted.

Owner quotes this must answer, checked in §10:
1. "when a burst of tokens comes in, it looks like a colorful glow, not a bunch of particles spawning in and creating a wave."
2. "the cycles are massive and moving fast which makes me think there should be big swirling waves but the surface is still."
3. "a true dancing dots orb with fourier epicycle forces throughout each layer of the orb."

## 1. Diagnosis of the current core (why it cannot look right)

`lab11/dots-gpu.js`, UPD shader (lines 36-47):

```glsl
vec3 nd = normalize(mix(n, home, 1.0 - exp(-uKt * uDt)) + 1e-6);     // direction eased toward 'home'
float rn = r + (rt - r) * (1.0 - exp(-uKr * uDt)); np = nd * rn;        // radius eased toward a target radius
... V.xyz = (np - P.xyz) / uDt;                                            // 'velocity' is only recorded, never used
```

- No forces, no momentum: the velocity texture is written but never read back. A dot cannot overshoot, carry, or collide.
- No neighbour interaction: a dot's motion depends only on its own `home` and the global packet list `uPk/uPq/uPa`. Pushing one dot does nothing to the next, so a wave cannot propagate; the "crest" is a parametric bump `disp = tanh(waves(home))` painted onto the target radius and tinted in the vertex shader.
- New tokens are injected as pinned homes near the tip, then diffused by a random walk of `home`. They appear, they do not arrive. That is the "colorful glow".
- The chain's arms only set the packet speed and a global swirl rotation `uRot`; nothing inside the ball moves differently from anything else. Big fast arms produce a global rigid turn plus a tint band, so "the surface is still".
- Inner layers are only a resting radius by age rank (`lutAt`), never stirred.

The r12 strip (`(internal render)`, viewed downscaled) shows exactly that: a uniform speckle ball with a magenta-tinted region, arcs drawn far outside the ball.

## 2. The new model in one page

| Thing | Truth it carries | How it is simulated |
|---|---|---|
| Particle | 1 token (1 dot = N tokens only above the cap) | position `x`, velocity `v`, birth time, kind (read/write), batch id, friend index, enemy index |
| Ball | the context | self-gravitating pressure fluid: central gravity vs pressure gives a round ball at rest; radius grows as `(N / N_ref)^(1/3)` by itself when particles are added |
| Layers | time (crust recent, mantle older, core oldest) | a particle's weight grows with age, so old particles sink (sedimentation = the "slow black hole"); a weak spring to its age-rank radius keeps the strata clean |
| Chain | the only driver | 6 nested arms, lengths from each layer's token count, rates from each band's token rate (as `waves.js` ARMS / BAND_CFG today); each arm is a paddle that drags nearby particles with its own velocity |
| Read of N tokens | input, outward | N cyan particles fountain from the tip INTO the ball at `v0_in`; the ball swells by N and a pressure crest runs around the shell |
| Write of N tokens | output, around | N magenta particles jet from the tip ALONG the tip's motion at `v0_tan`; the crust gets a tangential kick and a crest runs around, slightly faster than a read crest |
| Think | output, no deposit | no particles; the band rates rise, the arms speed up, the paddles stir, the layers swirl |
| Attention | axis | the chain's plane normal (as today, slerp tau 3 s); the paddles tilt with it, the fluid follows because it is pushed by them |
| Idle | gentle living motion, from truth | arms coast down on their band time constants; friend/enemy forces never fully settle (slow orbiting); sedimentation drift |
| Sleep | settle | central gravity off, screen-down gravity on; the fluid heaps physically; wake reverses it |

Units: `R` = the rest radius of the reference ball (`REST` in dots.js), 1 orb unit; time in seconds; particle mass 1.

## 3. Physics

### 3.1 State and integration

Per particle (float textures, ping-pong, as today):

```
POS  RGBA32F: x y z, t_birth
VEL  RGBA32F: vx vy vz, flags (kind 0 read / 1 write, sleeping, pinned)
META RGBA32F: friend idx, enemy idx, batch id, age-rank cache
```

Semi-implicit Euler, two substeps per 60 Hz frame (`dt_s = 1/120 s`):

```
a = F(x, v) ;  v += a dt_s ;  v *= exp(-gamma dt_s) ;  |v| <= v_max ;  x += v dt_s
```

Fixed `dt_s` regardless of frame time (a frame that is late runs 1 or 2 extra substeps, capped at 4; never a variable dt), so the sim is deterministic given a seed and an event log.

### 3.2 Forces (sum of six terms)

**F1 Central gravity (the dots rule's 0.995).** `F_g = -g(age) * x_hat * min(r, R_ball) / R_ball`, with `g(age) = g0 * (0.6 + 0.4 * age / (age + 120 s))`. Older particles are pulled harder, so they sink: crust, mantle, core by age. `g0` sets the rest pressure and so the resting radius together with the equation of state. Linear in r inside the ball (uniform-density self-gravity), so the ball is round and the rest state is a sphere.

**F2 Pressure and viscosity through a grid (the wave medium, SPH-lite).** Particles splat `(1, v)` into a uniform 3-D grid (§5), giving density `rho` and mean velocity `u` per cell. Equation of state and force:

```
p   = c^2 (rho - rho0) / rho0                  (c = wave speed, rho0 = rest density)
F_p = - grad p  / max(rho / rho0, 0.5)          sampled trilinearly at x
visc: v <- v + alpha_pic (u(x) - v)              (PIC blend; alpha_pic = 1 - exp(-nu dt_s))
```

The grid is the neighbour interaction: a particle that is pushed raises `rho` in its cell, `grad p` pushes the neighbours, they raise theirs. The linearised equations are the acoustic wave equation with speed `c`, so a pulse at the tip propagates through the shell at `c` and the viscosity term damps it. `c` is a single knob: a crest laps the globe (`2 pi R = 6.3 R`) in `6.3 / c` s. Default `c = 1.6 R/s` (lap 3.9 s, the owner's r12 read lap).

**F3 Age-rank radial spring (stratification assist, weak).** `F_r = -k_rank (r - r*(age)) x_hat`, with `r*(age)` the age-rank radius already defined in `dots-gpu.js` (`lutAt`), packed so ranks above 0.5 map to 0.88-1.0 R. `k_rank` is small (period of ~4 s) so it only tidies the strata that gravity and buoyancy produce; it never dominates a wave. Toggle for proof: with `k_rank = 0` the layers still form, only slower.

**F4 Soft wall (safety only).** `F_w = -k_w max(0, r - 1.12 R_ball) x_hat`. Never active in a normal run (an acceptance test counts how often it fires: must be 0 except during the first 0.3 s of a spawn fountain).

**F5 Dancing-dots pair forces (friends and enemies).** Each particle has a friend `f` and an enemy `e` (indices in META). Per dots.morgaes.is, `x' = 0.995 x + 0.020 x_f - 0.010 x_e` per step; expressed as forces:

```
F_pair = a_f (x_f - x) K(|x_f - x|) - a_e (x_e - x) K(|x_e - x|),   K(d) = exp(-(d / sigma)^2),  sigma = 0.3 R
```

Assignment is from the event log, never hidden randomness (owner, DOTS-FORCES-SPEC-1110): a particle's friend is another particle of the same batch (`friend = batchStart + hash(i) mod batchN`); its enemy is a particle of the other colour (`enemy = hash(i) mod N_other`, remapped when the other colour's count changes). Friends keep a read's or a write's sand cohesive so a deposit rides its wave as a clump instead of blurring into a tint; enemies keep cyan and magenta from mixing to a flat purple. The pair forces are weak (`a_f = 0.020 / dt_frame`, `a_e = 0.010 / dt_frame` scaled by `K`) and give the never-quite-still "dancing" texture at idle.

**F6 The chain's paddles (the only external driver).** From `chain3d.chainGeom`: for arm `j` (6 arms, nested from the nucleus), pivot `c_j` (the previous joint), end `c_{j+1}`, length `L_j`, angular velocity `omega_j` about its own plane normal `n_j`, pivot velocity `v_{c_j}` (the sum of the inner arms' motion). The arm's velocity field at the point of its segment nearest to `x` (parameter `s`, 0..1):

```
v_arm_j(x) = v_{c_j} + omega_j * n_j x (s L_j a_j)                  a_j = unit vector of the arm
d_j(x)     = distance from x to the segment
F_chain    = sum_j mu_j * W(d_j / h_j) * (v_arm_j(x) - v)             W(q) = (1 - q^2)^2 for q < 1, else 0
mu_j       = mu0 * L_j / R                                              (drag strength ~ arm size)
h_j        = clamp(0.5 L_j, 0.06 R, 0.2 R)                              (the paddle's half-width; this IS the drawn arm width)
```

So the force an arm exerts is `size x speed`: a bigger arm has a wider paddle and a stronger drag, a faster arm drags toward a faster velocity. Momentum injected per second by arm `j` is proportional to `L_j^2 omega_j` times the particles in its tube. The paddles are the only place the token rates touch the fluid.

**Layer mapping (headline).** Arm lengths come from the layers' token counts (today's `ARMS` shares x `E.layerFrac`), so the chain's core arms (`j = 0, 1`) span `0..0.50 R` from the nucleus, the mantle arms (`j = 2, 3`) span `0.50..0.80 R`, the crust arms (`j = 4, 5`) span `0.80..1.0 R`; `R` is the ball's live radius so the joints sit on the layer boundaries. Therefore the core particles are stirred only by the core epicycles at the core's rate (`BAND_CFG.core`: tau 300 s, slow, large), the mantle by the mantle epicycles (tau 45 s), the crust by the crust epicycles (tau 3 s, fast, small). Each layer's rotation rate converges to its arm's `omega_j` at steady stirring (drag toward the paddle velocity, viscosity spreading it through the shell, damping opposing it: `omega_layer -> omega_j * fill_j / (fill_j + gamma / mu_j)`, where `fill_j` is the fraction of the shell swept by the tube per revolution). This is the "epicycle forces throughout each layer", and it is the mechanism of the cutaway storyboard (`storyboard/06-layers-cutaway.md`).

### 3.3 Spawning (tokens become particles)

An event `{kind, tokens N, dur_s, subj}` (feed schema in `feeds.js`) spawns `N / tokensPerDot` particles over `dur_s` (at least 0.4 s so a fountain is visible even for an instantaneous event; at most the real duration). Each frame the spawn count is `rate x dt`, written through the injection ring (`uInjP/uInjV` textures, kept). The tip `T` and tip velocity `v_T` come from `chainGeom` for that frame.

```
read:   x0 = T + n_T * 0.10 R + disc(0.05 R)       v0 = v_T  - n_T * v0_in       v0_in = 2.0 R/s      kind 0 (cyan)
write:  x0 = T + disc(0.04 R)                        v0 = v_T  + t_T * v0_tan      v0_tan = 1.6 R/s     kind 1 (magenta)
think:  no particles; only the band rates
```

`n_T` is the outward normal at the tip, `t_T` the unit tip direction of travel, `disc()` a seeded Gaussian offset in the tangent plane. Read particles start just outside the surface and fly in (a fountain striking the ball: "outward = input" is the swell their volume adds plus the pressure they raise); write particles start on the surface and fly along the crust in the chain's direction (around = output).

Token count = force: the momentum injected is `N v0` with `v0` fixed, so a 20k read injects 50x the momentum of a 400 read. The crest height follows from the physics (pressure pulse amplitude ~ injected mass rate / `c`), it is not a formula; the saturation the owner asked for ("never big enough to blow up the orb") is physical: the injected particles are part of the fluid, so the mean kinetic energy per particle can never exceed `v0^2 / 2` no matter how big the event, and the wall never has to act.

### 3.4 How the wave emerges, how fast, how it decays

1. Read particles land at the tip at `v0_in`. Within ~0.2 s the viscosity term shares their momentum with the crust particles in their cells; the local density rises 20-40 % above `rho0`.
2. `grad p` pushes the neighbours outward (the surface bulges by the extra volume: a crest ~4-8 % of R for 20k into 100k) and sideways along the shell.
3. The sideways push is a pressure wave in the shell at speed `c` (bulk) and a surface displacement wave riding on it; it runs around the globe in `2 pi R / c` seconds, pushing dots as it passes (they move, then settle back: a real crest, dots carried a few % of R then returning).
4. Because the tip was moving at `v_T`, and the fluid under it is already swirling at the crust's `omega_5`, the crest is advected: observed crest speed `c + u_crust`. Writes add `v0_tan` along the motion, so a write crest's front moves at `c + u_crust + (a fraction of) v0_tan`: the write chases the read, by physics, by a modest margin.
5. Decay: linear damping `gamma` (default 0.3 /s) and viscosity `nu` (default 2 /s PIC) make the crest fall to 1/e in `tau ~ 1 / (gamma + 0.2 nu) ~ 2.5-3.5 s`: one lap clearly visible, a second faint. Both are knobs on the tuning panel.

The crest is coloured by the particles that make it (the read's cyan sand rides on it, cohesive through F5), and the bulge brightens because the density is higher there (render: brightness from the sampled `rho`), so a cyan crest is a cyan crest without any tinting.

### 3.5 Stability: timestep, speeds, energy

- **CFL.** Grid cell `h_g = 2.4 R / G` (`G = 64` -> `0.0375 R`). Require `c dt_s < h_g` (1.6 / 120 = 0.013 R, ok 3x) and `v_max dt_s < h_g / 2` (`v_max = 2.25 R/s`). The spawn speeds (2.0 R/s) are under `v_max`; the clamp is a safety and is counted.
- **Energy budget.** Per particle `E_i = |v_i|^2 / 2`. Bound: `mean E <= v0^2 / 2 = 2 R^2/s^2` by construction (§3.3). A thermostat samples the mean every 10 frames (reduction on a 64x64 downsample); if it exceeds `0.5 v0^2` (should never happen) `gamma` doubles for 1 s and the event is logged in the proof. Rest state mean E at idle: `< 0.005 R^2/s^2`.
- **Roundness.** Linear self-gravity plus an isotropic EOS has a spherical rest state. The ball's live radius is `R_ball = R (N_eff / N_ref)^(1/3)` with `N_eff` the age-weighted token volume (as today). Silhouette variation (mean radius of the outer 10 % in 96 equal-area cells, the r9 metric) targets: `<= 5 %` idle, `<= 12 %` at a 20k crest's peak.
- **Grid aliasing.** Nearest-cell splat then a 3-tap blur per axis (so the kernel is a 3x3x3 tent); force sampling trilinear; particles see a smooth field at 12 particles per cell average.
- **Pair forces** are capped at `|F_pair| <= 0.5 g0` so a friend across the ball cannot drag a particle through the core.

### 3.6 Sleep and wake (physical)

Sleep flag (or idle hold): `g(age)` fades to 0 over 1 s and a uniform gravity `g_down * down_hat` fades in; pressure stays; the arms stop (`omega -> 0` with their band tau). The fluid falls and heaps against a floor plane at `y = -1.05 R` (soft wall), with the crest-free trickle of a sand pile, the strata preserved (old at the bottom because `g(age)` is larger). Wake: reverse the fade over 1.5 s; the heap lifts, compresses into a ball, overshoots once (a visible breath), settles. No teleports (today's sleep eases every dot to a target heap position; removed).

## 4. Chain <-> fluid honesty

- **Sizes from tokens.** `L_j = share_j x reach x (layer tokens / layer ref)^(1/3)` with the layer token counts the orb reports (`layerFrac`), i.e. the arm's volume scales with its layer's tokens like the shell it stirs. Core arms are the biggest because the core holds the most tokens in a long session.
- **Rates: the paddle ladder (physics v1, as built; replaces the token-rate text that stood here).** Layer k of the dot cloud (surface to core, `rho` 1 / .72 / .46 / .14) turns at `Om_k`, the signed swirl of the chain TIP about the attention axis (`stepPhys`, `lab11/fluid-gpu.js`; writes only: a read leaves the tip still, so it spins nothing) averaged over its own time constant. The design, approved by the owner 2026-11-19 (D-ORB-1119a), is the SHORT ladder `tau = [1.5, 4, 8, 15] s` (`?phshort=1`; `orb.physState().tau` reports the ladder a page runs): a write's rotation is gone within about 15 s in every radius shell and nothing accumulates over writes. No idle spin constant: at idle every `Om_k` is 0. The token-rate EMA of `BAND_CFG` (waves.js:24, bands 3 / 45 / 300 s, a damped angular momentum) still sets the ARMS' own `omega_j` and so the tip's swirl, but it is no longer the layer rate of the fluid.
- *Legacy ladder (before 2026-11-19).* The page ran `tau = [1.5, 8, 40, 200] s` (the owner's 11-11 spec, `GPU.ph.tau` in `lab11/fluid-gpu.js`, still the default until `phshort` becomes the default): its deep shells kept turning for minutes (rigid-rotation e-folds by radius shell 7 / 8 / 10 / 19 / 42 / 45 / 564 s, `(internal note)`) and the rotation accumulated over writes, which is why the short ladder replaced it.
- **Drawn size = force size.** The overlay draws arm `j` as a segment of length `L_j` with stroke width `2 h_j` in orb units (projected), with a joint dot at `c_{j+1}` and a short arc (30 deg of its circle ahead of the end) showing where it is going. What you see is the paddle; its width is the tube that drags particles; its speed is the velocity they are dragged toward. So big fast arms mean big swirling flow in that layer, by construction.
- **One frame.** The sim and the overlay both consume `chainGeom(E, S, basis, ...)` once per frame (as r13 does). The tip is at the ball's live edge in the tip direction (`edgeAt`), so the fountain starts where the hand is.
- **Correlation test** (§7): per layer, the particles' measured angular velocity about `S` vs that layer's arm `omega` must correlate `>= 0.8` on a real feed replay.

## 5. Scale and performance

Targets: **100k particles at >= 30 fps on software GL** (SwiftShader headless, the proof path); **>= 1M at 60 fps on a real GPU** (Apple M-series, discrete), cap 4M (`1 dot = N tokens` above the cap, as today).

Platform: WebGL2 + `EXT_color_buffer_float` (what `dots-gpu.js` already requires). No compute shaders, no atomics, no transform feedback needed; everything is fragment passes and point draws with additive blending (the atomics-free binning).

Passes per frame (G = 64 grid, N = 1M):

| # | Pass | Work | Budget (real GPU) |
|---|---|---|---|
| 1 | clear grid atlas | 512x512 frags | 0.1 ms |
| 2 | splat: POINTS draw, one vertex per particle, additive blend of `(1, vx, vy, vz)` into the cell's texel (atlas: 64 slices of 64x64 = 512x512 RGBA32F) | N verts | 1.5 ms |
| 3 | blur x, y, z (3 passes, 3 taps each) | 3 x 262k frags | 0.3 ms |
| 4 | grid derive: `u = m / rho`, `grad p` (central differences), write `(gx, gy, gz, rho)` and `(ux, uy, uz, 0)` to 2 atlases (MRT) | 262k frags | 0.2 ms |
| 5 | particle update x2 substeps: 8 texel fetches x 2 atlases (trilinear), 2 fetches (friend, enemy), 6 segment distances, spawn ring, write POS/VEL/META (MRT) | 2 x N frags | 3 ms |
| 6 | render: POINTS, depth-tested alpha sprites, size by depth, brightness by `rho` | N verts | 2-4 ms |
| 7 | every 10 frames: energy reduction (64x64), proof readback (optional) | small | 0.1 ms |

Total ~8-9 ms at 1M: 60 fps with headroom. At 4M, substeps drop to 1 and the grid stays 64; expect ~25 ms (40 fps) on a laptop GPU, so the default cap is 1M and 4M is opt-in.

Software GL (100k): grid 32 (atlas 256x128), one substep, 100k frags per update; measured SwiftShader throughput on the current shader (131k dots) is ~20 fps with the packet loop; the new update shader has similar fetch count (18 vs the 24-packet loop), so 30 fps at 100k is expected. Proof runs use `?maxdots=100000&grid=32`.

LOD: render all, simulate all up to the cap. If a device cannot hold 60 fps at its count, halve the count (1 dot = 2 tokens), never the substep rate; the honesty of `1 dot = N tokens` is already in the model. A "follower" LOD (render-only dots bound to a simulated dot) is not planned: followers would be decoration.

Memory at 1M: POS + VEL + META x 2 (ping-pong) = 96 MB; grid atlases 3 x 4 MB; injection ring 1 MB. At 4M: 384 MB, fine on desktop.

Grid build detail (atomics-free): the vertex shader of the splat maps `x` to the cell `(ix, iy, iz)` and emits `gl_Position` at that texel's centre in the atlas (slice `iz` at `(iz % 8, iz / 8)`), `gl_PointSize = 1`; blending `ONE, ONE` sums. Particles outside the box (`|x| > 1.2 R`) are discarded from the grid (they are only ever spawn-fountain particles in flight).

Determinism: the sim is a pure function of `(seed, event log, frame count)`. Additive blending is order-dependent in float, which is reproducible on one GPU and may differ in the last bits between GPUs; the acceptance test therefore requires bit-identical results on the same machine and metric agreement within `1e-3 R` across machines.

## 6. Overlay

- Arms: 6 segments joint-to-joint in the orb frame, projected with the dots' projection, stroke width `2 h_j` (so width is the paddle), tinted by band (core, mantle, crust: three tints, not read/write), depth-tested against the dots (draw into the GL scene as thin quads with the same depth as the sprites, or in 2-D with per-segment occlusion from the depth buffer readback at 8 points per segment).
- Joints: a dot at each joint, radius 3 px; the tip 5 px in the current event's colour (cyan while reading, magenta while writing, white otherwise).
- Arcs: a 30 deg arc of each arm's own circle ahead of its end, 1 px, same tint, showing direction and the next quarter second of travel. Nothing else: no full circles, no leader lines.
- Bound: everything inside `1.1 R_ball` (the tip is at the edge by `edgeAt`; arcs are clipped).
- Cutaway view (`?view=cut`): a clip plane through the attention axis facing the camera removes the front half of the dots so the three layers and their arms are visible as rings; the overlay is unchanged. This is the storyboard-06 view and a launch shot.

## 7. Acceptance tests (pixels and metrics, headless software GL, 100k, seed 1)

All run by a successor of `pixel-truth.mjs` on the proof page, with the same 96-cell silhouette metric and dot-level readbacks (POS/VEL textures read back every 0.1 s during a test).

1. **Spawn visibility.** 20k read at t = 1 s, `dur 2 s`: in every frame of the spawn window, the count of particles with `age < 0.3 s` within `0.2 R` of the tip is `>= 90 %` of the particles spawned in that 0.3 s; their mean speed `>= 1.2 R/s` directed inward (`dot(v, -n_T) > 0.6 |v|`). Pixel: the 48x48 px window around the projected tip gains `>= 150` new cyan pixels per frame (brightness > 0.6) for the whole window; before the event it gains `< 10`.
2. **Wave propagation.** Track the crest as the azimuth (about `S`) of the maximum of the outer-10 % mean radius over the 96 cells, smoothed over 3 frames. From birth to `t + 4 s`: azimuth advances monotonically (allowing 10 deg of jitter) by `>= 270 deg`; its speed is within `+-25 %` of `(c + u_crust) / R_ball`; peak height `>= 4 % R` for 20k, `>= 1 % R` for 400 tokens, `<= 12 % R` for 200k; height at one lap `>= 25 %` of peak (one clear lap), at two laps `<= 25 %`.
3. **Write chases read.** Read 20k at t = 1 s, write 20k at t = 3 s: the magenta crest azimuth gap to the cyan crest shrinks monotonically and the crests are within 20 deg by `t + 6 s`.
4. **Chain-fluid correlation (per layer).** On the recorded real session feed (`(internal render)`), 60 s: for each layer, `omega_layer(t)` = mean over its particles of `(x x v) . S / |x_perp|^2`; Pearson correlation with the layer's arm `omega_j(t)` `>= 0.8`, lag (argmax of cross-correlation) `<= 0.5 s`. Also sign: the fluid never turns against its arm for more than 0.5 s.
5. **Layers swirl differently.** Think period with core, mantle, crust rates set to 1 : 2.5 : 7 (BAND_CFG omegas): the measured layer angular velocities are ordered `core < mantle < crust` with ratios within 40 % of the arms' ratios after 5 s.
6. **Roundness.** Silhouette variation `<= 5 %` idle, `<= 12 %` at any time during a 20k event; no particle beyond `1.15 R_ball` except spawn particles younger than 0.3 s; wall force fires on `< 0.1 %` of particle-steps.
7. **Energy.** Mean `E` never exceeds `0.5 v0^2`; the thermostat never triggers on the standard script; idle mean speed between `0.02` and `0.10 R/s` with context (never frozen), `< 0.005 R/s` 6 s into sleep.
8. **Frame rate.** Real GPU: `>= 58 fps` at 1M for 60 s of the standard script (measured by `requestAnimationFrame` timestamps, 1 % low `>= 50`). Software GL: `>= 30 fps` at 100k.
9. **Determinism.** Two runs with seed 1 and the same event log: POS textures bit-identical at `t = 10 s` on the same machine; all metrics above within `1e-3 R` across machines.
10. **No decoration.** Static scan of the shaders: no term in the force sum without an input from the event log, the chain, or the particle state (a reviewer checklist, not a script).

Pixel judgement stays mandatory (model notes, "judge on rendered pixels"): every stage below ends with a strip of 8 frames at 1440x900 viewed downscaled by a critic, labelled with the metrics.

## 8. Build plan (each stage publishable on its own)

- **Stage 1: particles with velocity (1 week).** New `lab12/fluid-gpu.js`: POS/VEL/META ping-pong, two substeps, F1 gravity + F3 rank spring + F4 wall + damping, spawn ring with velocity at the tip (F6 off, grid off). Render with depth-tested sprites. Publishable: the ball is round and breathes; a read is a visible fountain into the ball; a write a jet along the crust. Tests 1, 6, 7, 9.
- **Stage 2: the wave medium (1 week).** Grid atlas splat/blur/derive passes, F2 pressure + PIC viscosity. Publishable: a 20k read sends a crest around the globe. Tests 2, 3, 8 (software GL).
- **Stage 3: paddles in every layer (1 week).** F6 from `chainGeom`; arm lengths from layer tokens; cutaway view; overlay with width = paddle. Delete the packet crests and global swirl rotation. Publishable: think spins the layers at different rates; the cutaway shows three rings. Tests 4, 5.
- **Stage 4: dancing dots (3 days).** F5 friend/enemy from batches; tuning sliders (gravity, friend, enemy, c, nu, gamma, mu0, v0). Publishable: cohesive clumps on crests, idle dance.
- **Stage 5: sleep, wake, attention, real feeds (3 days).** Physical sleep (§3.6); attention axis carried over from r10 (the paddles tilt with it); `feeds.html` on the new core; three orbs side by side. Tests 7 (sleep), 8 (real GPU at 1M).
- **Stage 6: proof and launch strips (2 days).** `pixel-truth` successor runs tests 1-10 headless; storyboard-matching strips for the presentation.

What to delete from `lab11` when stage 3 lands (keep until then for A/B):
- `dots-gpu.js`: the UPD kinematic mover (home/target easing, `uMaxD`, `uKt`, `uKr`, `uVmax` as a kinematic clamp), the WAVES packet shader and `uPk/uPq/uPa`, deck mode (`H.w > 1.5` pinning, `uConv`), the home random-walk diffusion (`uDiff`), the sleep teleport, the vertex-shader tinting by packets (`ts`, `ov`, `pc`).
- `waves.js`: wave packets (crest birth, `GPU.read/write` tau/width/H/k), `maxPk`, `tauCrest`, `deck`, the damped-oscillator mode table (the surface is now the fluid); keep `ARMS`, `BAND_CFG`, `bandStep`, `terms()`, `chain()`, `layerFrac` plumbing, the editor's term schema.
- `dots.js`: `makeField/stepField/fieldAt` (the CPU 1600-node wave field) and the CPU `dots-orb.js` fallback (`reduced` mode): the 100k software-GL path replaces both.
- `chain3d.js`: keep; add `h_j` and `v_pivot` to the per-arm record.
- Tests tied to packets (`waves.test.mjs` crest sections, `waves-proof.test.mjs`, deck tests) are replaced by §7.

## 9. Defaults (the tuning panel, all on the URL hash as r12 does)

| knob | default | meaning |
|---|---|---|
| `g0` | 6 R/s^2 | central gravity at the surface |
| `c` | 1.6 R/s | wave speed (lap 3.9 s) |
| `rho0` | 12 / cell | rest density at G = 64 |
| `nu` | 2 /s | PIC viscosity rate |
| `gamma` | 0.3 /s | linear damping |
| `k_rank` | 2.5 /s^2 | stratification spring |
| `mu0` | 12 /s | paddle drag per unit arm length |
| `v0_in`, `v0_tan` | 2.0, 1.6 R/s | spawn speeds (read in, write around) |
| `a_f`, `a_e`, `sigma` | 0.020, 0.010 per frame, 0.3 R | dots rule |
| `v_max` | 2.25 R/s | CFL clamp (counted) |
| `G`, `substeps` | 64, 2 (32, 1 on software GL) | grid, integration |

## 10. Self-check against the owner's words

- "a bunch of particles spawning in and creating a wave": §3.3 spawns real particles with velocity at the tip, §3.4 is the wave they create through pressure; test 1 counts the spawned particles near the tip per frame, test 2 tracks the crest around the globe. The storyboard `02-read-burst.md` shows the fountain, the splash, the crest leaving the tip and lapping.
- "the cycles are massive and moving fast ... but the surface is still": §3.2 F6 makes every arm a paddle that drags the fluid of its own layer, and §4 ties drawn size to force size; test 4 requires correlation >= 0.8, test 5 requires the layers to turn at the arms' rates. The storyboard `03-think.md` shows the surface speckle shearing as the crust arm speeds up.
- "fourier epicycle forces throughout each layer": the layer mapping in §3.2 (core arms stir the core, mantle arms the mantle, crust arms the crust) and the cutaway storyboard `06-layers-cutaway.md`.
- "truth only": every force term has an input from the event log or the chain (§7 test 10); no idle constant, no packets, no tint, no pinned homes.
- "one orb, one fluid": one force law for both colours; colour is only the particle's kind.
- "layers are time, slow black hole": F1's age-weighted gravity sediments old tokens to the core.
- "never frozen, never fake": idle motion is coasting arms, pair-force dance and sedimentation; "sleep settles": a physical heap.
- "the tokens wait on deck" (6a+++): dropped; the tip itself is the spawn point (owner's default) and a deck would be a pinned region again. Can be revisited as a spawn-point option that queues the fountain, not pins dots.
