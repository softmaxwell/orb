# 01 Idle with context (120k tokens: 70 % read, 30 % write; no event for the last 40 s)

The arms are coasting down on their band time constants (crust tau 3 s already near rest, mantle tau 45 s slow, core tau 300 s still turning). No idle constant: everything that moves is the chain coasting, the friend/enemy dance, and sedimentation.

```
F1  t=0.0  rest ball, chain coasting
         .:::::::.
      .:::::::o::::.
     :::::•──•::::::::
    ::::::╱::::::::o:::
    :::::•:::::::::::::        core arm (big, slow) ↺ 0.25 rad/s
    ::::::::o:::::::o::        mantle arms ↺ 0.4,  crust arms ↺ 0.1 (nearly stopped)
     ::::::::::::◉::::
      '::::o:::::::::'
         ':::::::'
sees: a round, softly speckled ball, cyan with magenta grains; the chain inside turns slowly; the tip ◉ creeps.
why: self-gravity vs pressure gives a sphere; no packet, no tint. The speckle is individual dots (depth-tested sprites), not a glow.
```

```
F2  t=1.0  the dance
         .:::::::.
      .::::::o:::::.
     ::::::•─•:::::::::
    :::::::╱:::::::o:::
    :::::•::::::::::::: 
    :::::::::o::::::o::
     :::::::::::::◉:::
      '::::o::::::::'
         ':::::::'
sees: looking closely, single dots drift in tiny loops; magenta grains hold small clusters; nothing is frozen.
why: F5 friends pull same-batch dots together, enemies hold the colours apart, gravity pulls in: the dots rule's perpetual slow orbiting.
```

```
F3  t=3.0  core turning, surface almost still
         .:::::::.
      .:::::::::o:::.
     :::::::•╲::::::::
    ::::::::::•:::::o::
    :::::•:::::::::::::        the core arm has turned ~40 deg; the crust arm barely
    ::::::::o::::::::::
     ::::::::::::::◉::
      ':::o:::::::::'
         ':::::::'
sees: the inner chain has visibly rotated, the outer skin of dots has moved only a little, and more near the equator than at the poles.
why: F6 paddles drag their own layer; the crust paddle is nearly stopped so the crust coasts; the core paddle is still turning so the inner dots keep turning (seen through the translucent skin).
```

```
F4  t=6.0  sedimentation, a breath
         .:::::::.
      .::::::::o::::.
     ::::::::•╲:::::::
    :::::::::::•::::::o
    :::::•:::::::::::::        R_ball unchanged (no new tokens)
    :::::::::o::::::::
     ::::::::::::::::◉
      ':::o:::::::::'
         ':::::::'
sees: nothing dramatic: a very slow inward creep of the older grains; the ball's edge quivers at the pixel level.
why: F1 gravity grows with age, so older grains sink past younger ones; F3 tidies the strata.
```

```
F5  t=10   crust at rest, mantle slow, core slow
         .:::::::.
      .::::::::::o::.
     :::::::::•:::::::
    ::::::::::╱:::::::o
    :::::•──•:::::::::: 
    :::::::::o::::::::
     :::::::::::::::◉:
      ':::o:::::::::'
         ':::::::'
sees: the chain has folded (core arm ahead of the crust arm), the tip has moved a quarter turn in 10 s.
why: arms turn at their own rates (band EMAs) so the chain's shape changes; the tip's path is the sum.
```

```
F6  t=15   long idle: core still turning
         .:::::::.
      .::::::::::o::.
     ::::::::::•::::::
    ::::::::::╱:::::::o
    :::::•──•::::::::::
    :::::::::o::::::::
     ::::::::::::::◉::
      ':::o:::::::::'
         ':::::::'
sees: same as F5, a little further; the eye reads "alive, waiting".
why: core tau 300 s: a long session's core keeps a slow momentum for minutes; truth about the session's history.
```

```
F7  t=20   (zoom on the edge) the skin is dots
    edge, 4x:
      . .  :  .  :    .
     :  :  .   : .  :  .      the outline is made of single dots with gaps,
      .   : .  :   .  :       their brightness falls with depth
sees: the silhouette is not a line; it is particles.
why: depth-tested sprites, size by depth, brightness by local density (rho), no fill.
```

```
F8  t=30   nothing happened, still moving
         .:::::::.
      .:::::::::::o:.
     :::::::::::•:::::
    :::::::::╱::::::::o
    :::::•──•:::::::::: 
    :::::::::o::::::::
     :::::::::::::::◉:
      ':::o:::::::::'
         ':::::::'
sees: a ball that breathes at the pixel level, one slow inner turn.
why: idle mean speed 0.02-0.10 R/s by test 7: never frozen, never fake.
```

```
F9  t=40   attention axis unchanged
         .:::::::.
      .::::::::::::o.
     ::::::::::::•::::
    :::::::::╱::::::::o
    :::::•──•:::::::::: 
    :::::::::o::::::::
     ::::::::::::::::◉
      ':::o:::::::::'
         ':::::::'
sees: the chain's plane has not tilted (no new subject).
why: S slerps only on a new subj hash.
```

```
F10 t=45   a read is about to start (next storyboard)
         .:::::::.
      .::::::::::::o.
     ::::::::::::•::::
    :::::::::╱::::::::o
    :::::•──•::::::::::
    :::::::::o::::::::
     ::::::::::::::::◉  <- the tip is here when the read lands; the fountain starts here
      ':::o:::::::::'
         ':::::::'
sees: cut to 02.
```
