# 06 HEADLINE: cutaway side view, three layers each swirling under its own epicycle

The owner: "i have yet to see a true dancing dots orb with fourier epicycle forces throughout each layer of the orb."

View: `?view=cut`. The camera looks along the attention axis S (so every arm turns in the picture plane); a clip plane through S facing the camera removes the front half of the dots, so we look INTO the ball at the three nested shells and the chain's six arms sitting inside them. The chain is nested outward from the nucleus: arms 0-1 (core, biggest, slowest) end at the core/mantle boundary, arms 2-3 (mantle) end at the mantle/crust boundary, arms 4-5 (crust, smallest, fastest) end at the surface. Each arm is a paddle: the dots within its tube (drawn as its stroke width) are dragged toward its velocity.

Scene: a session with 400k tokens of context (core 260k, mantle 110k, crust 30k). At t = 0 a long think starts (output 500 tok/s); at t = 6 a 20k read; at t = 9 a 5k write.

```
F1  t=0.0  cut view at rest: three shells, six arms, one chain
                 ╭────────────────────╮
               ╭─┤   crust  (30k)     ├─╮
             ╭─┤ ╭──────────────────╮ ├─╮
            ╭┤ │ │  mantle (110k)   │ │ ├╮
            ││ │ │ ╭──────────────╮ │ │ ││
            ││ │ │ │  core (260k) │ │ │ ││
            ││ │ │ │  •──────•    │ │ │ ││      arm 0 (core, L 0.30), arm 1 (core, L 0.20)
            ││ │ │ ╰───────────•──╯ │ │ ││      arm 2 (mantle, 0.17), arm 3 (mantle, 0.13)
            ││ │ ╰────────────────•─╯ │ ││      arm 4 (crust, 0.12), arm 5 (crust, 0.08) -> tip ◉ on the surface
            ╰┤ ╰────────────────────•─╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────◉───╯
sees: a ball cut open: a dense old core, a mantle band, a thin crust band; the chain zigzags from the centre to the skin with its joints ON the layer boundaries.
why: arm lengths = layer token counts (§4), so the joints land on the boundaries by construction.
```

```
F2  t=1.0  think: crust arms spin up first (tau 3 s)
                 ╭────────────────────╮
               ╭─┤ >>>>>>>>>>>>>>>>>> ├─╮      crust ↺ 3 rad/s rising to 7
             ╭─┤ ╭──────────────────╮ ├─╮
            ╭┤ │ │                  │ │ ├╮      mantle ↺ 0.4 (not yet)
            ││ │ │ ╭──────────────╮ │ │ ││
            ││ │ │ │              │ │ │ ││      core ↺ 0.25
            ││ │ │ │  •──────•    │ │ │ ││
            ││ │ │ ╰───────────•──╯ │ │ ││
            ││ │ ╰────────────────•╱╯ │ ││      arms 4-5 have whipped ahead (bent counter-clockwise)
            ╰┤ ╰───────────────────◉──╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: only the outer band begins to turn; the two short arms in it are bent ahead and the dots around them streak the same way.
why: band EMAs: crust tau 3 s answers in a second; F6 crust paddles drag only the crust (their tubes are inside the crust band).
```

```
F3  t=2.5  crust ring turning fast; mantle starting
                 ╭────────────────────╮
               ╭─┤ >>>>>>>>>>>>>>>>>> ├─╮      crust ↺ 6
             ╭─┤ ╭──>>>>>>>>>>>>>>>──╮ ├─╮
            ╭┤ │ │>                >│ │ ├╮      mantle ↺ 1.0 rising
            ││ │ │ ╭──────────────╮ │ │ ││
            ││ │ │ │              │ │ │ ││      core ↺ 0.3
            ││ │ │ │  •──────•    │ │ │ ││
            ││ │ │ ╰───────────•╱─╯ │ │ ││      arms 2-3 bending ahead now
            ││ │ ╰────────────•─╱─╯ │ ││
            ╰┤ ╰──────────◉──────────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: two rings turning at two speeds: the crust fast, the mantle slow; a shear line between them with grains drawn into spirals.
why: differential rotation; viscosity (nu) couples the shells only weakly, so each follows its own paddle (test 5).
```

```
F4  t=5.0  three rates (the headline frame)
                 ╭────────────────────╮
               ╭─┤ >>>>>>>>>>>>>>>>>> ├─╮      crust  ↺ 7.0   (arms 4-5, short, fast)
             ╭─┤ ╭──>>>>>>>>>>>>>>>──╮ ├─╮
            ╭┤ │ │>                >│ │ ├╮      mantle ↺ 2.2   (arms 2-3, medium)
            ││ │ │ ╭─>>>>>>>>>>>─╮ │ │ ││
            ││ │ │ │>            >│ │ │ ││      core   ↺ 0.5   (arms 0-1, long, slow)
            ││ │ │ │  •────•      │ │ │ ││
            ││ │ │ ╰───────╲•─────╯ │ │ ││
            ││ │ ╰─────────◉╲•──────╯ │ ││      the chain is now wound into a spiral: inner arms behind, outer arms ahead
            ╰┤ ╰────────────────────────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: three nested rings of dots turning at three visibly different speeds, each with its own arm pair inside it, the chain wound into a spiral from slow centre to fast skin. This is "epicycle forces throughout each layer".
why: each shell converges toward its arm's omega (§3.2 layer mapping), and the arms' sizes x speeds are the only input.
```

```
F5  t=6.0  a 20k read lands at the tip (crust): the wave is in the crust shell
                 ╭────────────────────╮
               ╭─┤ >>>>>>>>>>>>>##### ├─╮<··   fountain into the skin at the tip; a crest (#) in the crust ring
             ╭─┤ ╭──>>>>>>>>>>>>>>>──╮ ├─╮
            ╭┤ │ │>                >│ │ ├╮
            ││ │ │ ╭─>>>>>>>>>>>─╮ │ │ ││
            ││ │ │ │>            >│ │ │ ││
            ││ │ │ │  •────•      │ │ │ ││
            ││ │ │ ╰───────╲•─────╯ │ │ ││
            ││ │ ╰──────────╲•──────╯ │ ││
            ╰┤ ╰─────────────◉───────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: the crest runs around inside the crust band, carried by the crust's fast swirl; the mantle below it dents slightly as it passes.
why: pressure pulse in the shell (F2) advected by the crust's flow; the dent is the wave's radial pressure on the layer below (waves between layers).
```

```
F6  t=7.0  the crest laps; a weaker ripple crosses into the mantle
                 ╭────────────────────╮
               ╭─┤ ###>>>>>>>>>>>>>>> ├─╮      crest at 10 o'clock already (c + u_crust: fast)
             ╭─┤ ╭##>>>>>>>>>>>>>>>──╮ ├─╮     a fainter # band under it in the mantle, lagging
            ╭┤ │ │>                >│ │ ├╮
            ││ │ │ ╭─>>>>>>>>>>>─╮ │ │ ││
            ││ │ │ │>            >│ │ │ ││
            ││ │ │ │  •────•      │ │ │ ││
            ││ │ │ ╰───────╲•─────╯ │ │ ││
            ││ │ ╰──────────╲•──────╯ │ ││
            ╰┤ ╰─────────────◉───────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: the wave is mostly in the skin, but a softer ring of compression follows it one layer down.
why: the mantle is denser and slower, so the transmitted wave is weaker and lags (impedance step at the boundary).
```

```
F7  t=9.0  5k write at the tip: a magenta jet skims the crust, chases the cyan crest
                 ╭────────────────────╮
               ╭─┤ >>>>>>>@@@>>>>###> ├─╮      magenta crest (@) behind the cyan crest (#), catching up
             ╭─┤ ╭──>>>>>>>>>>>>>>>──╮ ├─╮
            ╭┤ │ │>                >│ │ ├╮
            ││ │ │ ╭─>>>>>>>>>>>─╮ │ │ ││
            ││ │ │ │>            >│ │ │ ││
            ││ │ │ │  •────•      │ │ │ ││
            ││ │ │ ╰───────╲•─────╯ │ │ ││
            ││ │ ╰──────────╲•──────╯ │ ││
            ╰┤ ╰─────────────◉oo─────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: the write's crest is in the same ring, moving a little faster, with its magenta dots in it.
why: tangential spawn velocity adds to the crust flow (test 3).
```

```
F8  t=14   think ends; the rings coast at different rates
                 ╭────────────────────╮
               ╭─┤ >>>>>>>>>>>>>>>>>> ├─╮      crust ↺ 3 (falling fast, tau 3 s)
             ╭─┤ ╭──>>>>>>>>>>>>>>>──╮ ├─╮
            ╭┤ │ │>                >│ │ ├╮      mantle ↺ 2.0 (holding, tau 45 s)
            ││ │ │ ╭─>>>>>>>>>>>─╮ │ │ ││
            ││ │ │ │>            >│ │ │ ││      core ↺ 0.55 (still rising a little, tau 300 s)
            ││ │ │ │  •────•      │ │ │ ││
            ││ │ │ ╰───────╲•─────╯ │ │ ││
            ││ │ ╰──────────╲•──────╯ │ ││
            ╰┤ ╰─────────────◉───────╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: the skin slows down while the mantle keeps turning; for a moment the middle ring is the fastest.
why: band taus differ; each shell remembers the think period for as long as its band does.
```

```
F9  t=60   time-lapse: the read's tokens have sunk into the mantle
                 ╭────────────────────╮
               ╭─┤                    ├─╮      crust: the newest 10k only
             ╭─┤ ╭──────····────────╮ ├─╮     the 20k read (·) now sits in the mantle band
            ╭┤ │ │                  │ │ ├╮
            ││ │ │ ╭──────────────╮ │ │ ││
            ││ │ │ │              │ │ │ ││
            ││ │ │ │  •──────•    │ │ │ ││
            ││ │ │ ╰───────────•──╯ │ │ ││
            ││ │ ╰────────────────•─╯ │ ││
            ╰┤ ╰────────────────────◉─╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: the bright cyan band that arrived at the skin is now one layer down, dimmer; the crust arm is shorter, the mantle arm longer.
why: F1 age-weighted gravity (the slow black hole); arm lengths follow the layers' token counts.
```

```
F10 t=1h   time-lapse: into the core
                 ╭────────────────────╮
               ╭─┤                    ├─╮
             ╭─┤ ╭──────────────────╮ ├─╮
            ╭┤ │ │                  │ │ ├╮
            ││ │ │ ╭──────────────╮ │ │ ││
            ││ │ │ │  ····        │ │ │ ││      the read's dots are in the core now
            ││ │ │ │  •──────•    │ │ │ ││
            ││ │ │ ╰───────────•──╯ │ │ ││
            ││ │ ╰────────────────•─╯ │ ││
            ╰┤ ╰────────────────────◉─╯ ├╯
             ╰─┤                        ├─╯
               ╰────────────────────────╯
sees: an hour of work has sunk toward the centre, the core arm has grown with it; the launch time-lapse beat.
why: "layers are time": the only way into the core is to be old.
```

Drawing: `layers-cutaway.svg` is F4 as a picture (three rings, six arms, rates labelled).
