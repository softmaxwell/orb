# Orb physics storyboard (Maxwell's Orb, 2026-11-11)

The target picture, frame by frame, for the physics core in `../ORB-PHYSICS-DESIGN.md`. These are sketches of what a viewer must see; the builder's proof strips are judged against them.

Files
- `01-idle.md` idle with context (10 frames)
- `02-read-burst.md` a 20k-token READ: fountain at the tip, splash, crest laps the globe (10 frames)
- `03-think.md` a think period: the chain spins up, each layer swirls with its own arm (10 frames)
- `04-write-burst.md` WRITE bursts: magenta jets along the crust, a faster crest, the write chases the read (10 frames)
- `05-sleep-wake.md` sleep, settle, wake (10 frames)
- `06-layers-cutaway.md` HEADLINE: cutaway side view, three layers each swirling under its own epicycle (10 frames)
- `layers-cutaway.svg` the cutaway as a drawing
- `read-burst-wave.svg` four panels of the read burst

Legend (all ASCII frames)
```
 .  :  faint / dense cyan (read) dots          o  @  faint / dense magenta (write) dots
 #     a crest: compressed, bright dots         ~     a trough / rarefied dots
 ◉     the chain tip (spawn point)              •     a chain joint
 ─ │ ╱ ╲  arm segments (the paddles; width in the real drawing = the tube that drags dots)
 >>> <<< ^^^ vvv  velocity of a group of dots   ↻ ↺  a layer's sense of rotation and rate
 S     the attention axis (points at you in most frames, so the chain turns in the picture plane)
```
Every frame: `F<n>  t=<s>  <what happens>` then the picture, then "sees:" (what the viewer sees) and "why:" (why it reads as particles and physics, or which force makes it). The camera is the dash camera (slight tilt, axis roughly toward the viewer) unless the frame says "side" or "cut".
