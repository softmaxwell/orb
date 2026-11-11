# 02 A 20k-token READ burst (context 100k before; event dur 2.0 s; tip at 3 o'clock, chain turning counter-clockwise)

Spawn: 20k cyan particles over 2 s = 10k/s = ~167 per frame, each born 0.10 R outside the surface at the tip, moving INTO the ball at 2.0 R/s plus the tip's own velocity. Expected crest: 4-8 % of R, lap in ~3.9 s (c = 1.6 R/s plus crust advection), one clear lap, a faint second.

```
F1  t=0.00  the read lands; first frame of the fountain
         .:::::::.
      .:::::::::::::.
     :::::::::::::::::
    ::::::::::::::::::: ·
    :::::•──•────•:::◉<··      167 new cyan dots, in a thin stream, flying at the ball
    ::::::::::::::::::: ·
     :::::::::::::::::
      ':::::::::::::'
         ':::::::'
sees: a thin bright stream of separate dots appears just outside the tip, pointing in. The ball has not reacted yet.
why: §3.3 spawn: x0 = T + 0.10 R n_T, v0 = v_T - 2.0 R/s n_T. They are born OUTSIDE and fly IN: the eye reads "arriving".
```

```
F2  t=0.10  the stream strikes the surface
         .:::::::.
      .:::::::::::::.
     :::::::::::::::::
    :::::::::::::::::::··
    :::::•──•────•::::#<<<··   first dots hit the crust; the dots under them are shoved inward and sideways
    :::::::::::::::::::··
     :::::::::::::::::
      ':::::::::::::'
         ':::::::'
sees: the stream is now a continuous fountain; where it hits, the skin brightens (#) and dots under the impact squash.
why: F2 pressure: local rho jumps 20-40 % above rest; the brightness is rho (render), not a tint.
```

```
F3  t=0.25  splash: the bulge forms, the first ring leaves
         .:::::::.
      .:::::::::::::.
     :::::::::::::::##
    :::::::::::::::::##::
    :::::•──•────•:::##<<<··   dots at the impact push outward (the bulge) and the push runs along the skin
    :::::::::::::::::##::
     :::::::::::::::##
      ':::::::::::::'
         ':::::::'
sees: a crescent of bright dots widens around the impact like a stone in water; the edge there stands out ~3 % of R.
why: grad p pushes neighbours sideways through the shell at c; the bulge is extra volume + pressure.
```

```
F4  t=0.60  the crest leaves the tip in the chain's direction
         .:::::::.
      .::::::::::::##.
     ::::::::::::::##::
    :::::::::::::::::##:
    :::::•──•────•:::::<<<··   crest ahead (counter-clockwise, 12 o'clock side), tail behind; fountain still running
    ::::::::::::::::##::
     :::::::::::::##::
      ':::::::::::::'
         ':::::::'
sees: the crest is asymmetric: it runs mostly with the chain (up and around), and more slowly against it.
why: the crust is already swirling at omega_5 (F6) and the tip is moving; the wave is advected: speed c + u_crust one way, c - u_crust the other. The slow backward part fades fastest.
```

```
F5  t=1.00  the crest is a quarter turn out; the fountain is a cyan ridge
         .::::####:.
      .:::::####::::::.
     ::::::::##::::::::
    :::::::::::::::::::      cyan sand (the read's own 10k dots so far) rides on the crest as a cohesive clump
    :::::•──•────•:::::<<<··
    :::::::::::::::::::
     :::::::::::::::::
      ':::::::::::::'
         ':::::::'
sees: a hump, visibly higher than the ball's edge, with a brighter band of dots, moving around; the ball is ~4 % bigger.
why: F5 friends keep the batch together; R_ball = R (N/N_ref)^(1/3) grows as the 10k join the fluid.
```

```
F6  t=2.00  fountain ends; crest at half lap (9 o'clock), tail still visible
         .:::::::.
      .:::::::::::::.
    ####:::::::::::::
   ####:::::::::::::::
   ###::•──•────•::::◉       crest opposite the tip; the tip has itself moved a bit
   ####:::::::::::::::
    ####:::::::::::::
      ':::::::::::::'
         ':::::::'
sees: the hump is now on the far side; behind it the dots have settled back down. The tip is clean (no more stream).
why: a real wave: dots are displaced as it passes and return (test 2 tracks this crest 270 deg).
```

```
F7  t=2.80  three-quarter lap; trough behind the crest
         .:::::::.
      .:::::::::::::.
     :::::::::::::::::
    :::::::::::::::::::
    ::::•──•────•:::::◉
    :::::::::::::::::::
     :::::::::::::::::
      '::####::::::'       crest at 6 o'clock, a slight dip (~) just behind it
         '~~####'
sees: hump at the bottom, with a faint flattening just behind it.
why: pressure waves have a rarefaction behind the compression; the viewer reads "water".
```

```
F8  t=3.90  one lap: the crest returns to the tip, lower
         .:::::::.
      .:::::::::::::.
     :::::::::::::::::
    :::::::::::::::::::
    ::::•──•────•:::::##      height now ~ 1/e of the peak; cyan band still coherent
    ::::::::::::::::::##
     :::::::::::::::::
      ':::::::::::::'
         ':::::::'
sees: the hump comes round to where it started, visibly lower; the read's cyan dots are spread over a 90 deg band of the crust.
why: gamma + nu give tau ~3 s; the clump has sheared by the crust's differential rotation.
```

```
F9  t=6.0   second lap, faint; the ball is bigger and more cyan
         .:::::::::.
      .:::::::::::::::.
     :::::::::::::::::::
    :::::::::::::::::::::
    ::::•──•────•::::::::◉     R_ball up ~6 % from 100k -> 120k; the chain's crust arm grew with its layer
    :::::::::::::::::::::
     :::::::::::::::::::
      ':::::::::::::::'
         ':::::::::'
sees: the swell is permanent (more tokens), the wave is nearly gone, the crust arm is longer.
why: §4: arm length from layer tokens; the crust just gained 20k.
```

```
F10 t=12    settled; the read's dots have begun to sink
         .:::::::::.
      .:::::::::::::::.
     :::::::::::::::::::
    :::::::::::::::::::::
    ::::•──•────•:::::::◉
    :::::::::::::::::::::
     :::::::::::::::::::
      ':::::::::::::::'
         ':::::::::'
sees: calm, bigger ball; the bright new band is dimmer and slightly below the skin.
why: F1 age-weighted gravity: the new tokens are now 12 s old and start their slow fall toward the mantle.
```

Contrast with today (r12 strip): there, 20k tokens appear as a pale cyan tint over a region near the tip, the edge does not move, and nothing travels. Here, every one of the frames F1-F3 shows individual dots outside the ball flying in, and F4-F8 show one hump going round.
