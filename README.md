# Out of Frame

A 2D puzzle-platformer built for desktop and mobile browsers. Guide **Ila**, a young trail-keeper with a lantern, through 12 forest rooms to the glowing exit arch. The edge of the screen is a doorway: walking off an open edge wraps Ila to the opposite side while reshaping the forest's rules.

---

## Game Objective

Reach the glowing exit arch in each of the 12 rooms using as few edge crossings as possible:
- **3 Rings**: Crossings at or under **Par**
- **2 Rings**: **Par + 1** crossings
- **1 Ring**: Any completion

Earning rings awards **Shards**, which unlock new cloaks and lantern glow colours in the **Outfits** screen.

---

## Design — "The Frame Is The Interface"

*Out of Frame* treats the screen edge itself as a doorway rather than hiding the game behind a stack of static buttons:

- **Homepage Edge Doors**:
  - **Left Edge (Canopy Blue)** → **Play**: Walking Ila off the left edge triggers a brief gravity-flip title demo before Room 1 begins.
  - **Right Edge (Still Violet)** → **Rooms**: Briefly mirrors the title scene before opening the winding **Forest Trail** map.
  - **Top Edge (Mist Coral)** → **How it works**: Opens the one-screen animated guide for all four rules and the Domino Protocol.
  - **Bottom Edge (Moonroot Mint)** → **Settings**: Opens audio, accessibility, quality, and touch layout controls.
  - A glowing **Continue** lantern and Ring/Chain-badge lantern marks sit right inside the clearing.
- **Accessibility**:
  - Full **keyboard** (`Tab` / `Arrow` / `Enter` / `Esc`), **mouse**, **touch** (`>= 56–72 px` targets with `safe-area-inset` support), and **gamepad** navigation with visible dashed focus rings.
  - **Reduced Motion**: Automatically respects `prefers-reduced-motion: reduce` and includes a manual toggle (disables camera shake, edge ripples, and title/ambient motion).
  - Never relies on colour alone: every rule pairs a distinct icon, name, and edge glow.
- **Adaptive Quality**:
  - Monitors frame times over 2-second windows (`Auto` mode, or manual `High` / `Low` in Settings). If average frame time exceeds `20 ms`, particles automatically scale down to `40%`, volumetric rays disable, and edge mist simplifies to preserve 60 fps on mid-range phones.

---

## How to Play

### Controls

| Action | Desktop (Keyboard) | Phone (Touch) | Gamepad |
| --- | --- | --- | --- |
| Move Left / Right | `A` / `D` or `←` / `→` | Bottom-left `◀` / `▶` buttons | Left Stick / D-Pad `◀` / `▶` |
| Jump (hold for higher) | `Space`, `W`, or `↑` | Bottom-right `▲` button | `A` / `B` / D-Pad `▲` |
| Restart Room | `R` | Pause menu → Restart Room | `Y` / Back |
| Pause / Back | `Esc` | Top-right `❚❚` button | `Start` |
| Chain Log | `C` | Top-right `⚡` button | — |
| Mute / Unmute | `M` | Settings → Mute All | — |
| Fullscreen | `F` | Settings / browser | — |
| Debug Overlay | `Shift+D`, `F3`, or `` ` `` | — | — |

On phones, the game plays in **landscape mode**; rotating to portrait pauses the game and displays a rotate prompt. Touch buttons appear automatically when touch input is detected and can be resized, re-positioned (left-handed mode), or faded in **Settings**.

---

## The Four Forest Rules

Each open screen edge toggles a modular rule when Ila's hitbox crosses fully past it (crossing the same edge again turns it off; rooms 1–10 allow **1** active rule, while rooms 11–12 allow **2**):

1. **Left Edge — Upside-Down Canopy (Blue)**: Flips gravity so Ila falls upward and walks on the ceiling.
2. **Right Edge — Still Water (Violet)**: Mirrors the room geometry, hazards, and exit left-to-right while keeping Ila's screen position.
3. **Top Edge — Mist Hollow (Coral)**: Slows world time for patrolling beetles and laser cycles to `0.4x`, while Ila stays at `1.0x`.
4. **Bottom Edge — Moonroot (Mint)**: Makes phase walls (`S`) passable and solidifies ghost roots (`G`).

---

## Special mechanism: The Domino Protocol (Path A)

A dynamic chain-reaction system where one player action triggers at least three connected consequences across `PHYSICS`, `HAZARDS`, `STRUCTURE`, and `PROGRESSION`.

```
Player / AI Action ──▶ Event Bus (EDGE_CROSS, BUTTON_PRESS, SHARD_LIT, ...)
                              │
                              ▼ (evaluate `when` + world-time `after` delay)
                       Travelling Pulse ──▶ Target Action (gate / bridge / laser / arch)
                              │                     │
                              └──── emits next ◀────┘ (depth ≤ 12, no repeat links)
```

### Events & Actions
- **Events**: `EDGE_CROSS`, `RULE_ON`, `RULE_OFF`, `BUTTON_PRESS`, `RING_COLLECTED`, `SHARD_LIT`, `GATE_OPEN`, `GATE_CLOSE`, `LASER_OFF`, `LASER_ON`, `DRONE_ALERT`, `DRONE_SLEEP`, `BRIDGE_GROWN`, `BRIDGE_WITHERED`, `ARCH_UNLOCKED`, `PILLAR_LIT`, `RING_PATH_REVEALED`.
- **Actions**: `openGate`, `closeGate`, `laserOff`, `laserOn`, `droneAlert`, `droneSleep`, `droneFlip`, `growBridge` (floor or ceiling), `lightShard`, `unlockArch`, `lightPillar`, `revealRings`.

### How State Changes a Chain
- **Mist Hollow (Slow Time)**: All `after` delays run on world time (`0.4×`), stretching chain delays by **2.5×** (shown in the Chain Log).
- **Still Water (Mirror)**: Chain endpoints and `when: { ruleActive: "mirror" }` branches propagate in the mirrored layout.
- **Upside-Down Canopy (Flipped Gravity)**: Bridges with `ceilingTiles` grow on the ceiling side, and `when: { ruleActive: "gravity" }` selects ceiling branches.

### Worked Example — Room 3 (First Flip)
1. Walk off the left edge → `EDGE_CROSS:left` (`[PHYSICS]` gravity flips).
2. After `0.25 s` → `[STRUCTURE]` ceiling shard `c1` ignites (`SHARD_LIT:c1`).
3. After `0.35 s` → `[HAZARDS]` ceiling laser turns off for `6 s` (`LASER_OFF:0`).
4. After `0.35 s` → `[PROGRESSION]` exit arch unlocks (`ARCH_UNLOCKED`).

### Room Chains

| Room | Trigger | Chain Summary |
| --- | --- | --- |
| 1. First Steps | — | Tutorial room (wider thorn pit, 3 rings) |
| 2. Gate and Drone | `BUTTON_PRESS:0` | Gate opens → 8 s vine bridge grows → beetle wakes & speeds up → shard lights |
| 3. First Flip | `EDGE_CROSS:left` | Gravity flips → ceiling shard lights → laser off 6 s → arch unlocks |
| 4. Ceiling Run | `EDGE_CROSS:left` | Ceiling shards wave-light → gate opens → beetle alerted; 2nd cross unlocks arch |
| 5. Mirror Image | `EDGE_CROSS:right` | Room mirrors → water gate opens → vine platform grows → beetle flips → arch unlocks |
| 6. Mirror Maze | `EDGE_CROSS:left` / `right` | Left: shard → laser off; Right: mirror → bridge grows → arch unlocks |
| 7. Slow Start | `EDGE_CROSS:top` | Slow time → laser shifts to safe window → wall shard lights → gate opens → arch unlocks |
| 8. Slow Climb | Beetle touches shard | Systemic `SHARD_LIT` → laser off 6 s → 8 s bridge grows → arch unlocks |
| 9. Phase Through | `EDGE_CROSS:bottom` | Moonroot → ring path reveals → lantern shard lights → arch unlocks |
| 10. Ghost Bridge | `EDGE_CROSS:bottom` | 5 s ghost bridge forms → ceiling gate opens → laser off 8 s → arch unlocks |
| 11. Double Trouble | `EDGE_CROSS:left` (with Moonroot) | Ceiling resonance opens gate → laser off 10 s → arch charges & unlocks |
| 12. Out of Frame | `RULE_ON` × 3 within 10 s | 3 pillars lit → gate opens → laser off → bridge grows → beetle sleeps → arch unlocks |

### Where the Code Lives
- [`src/chain.js`](src/chain.js): Event bus, `ChainEngine`, `when` evaluator, world-time delay scheduler, loop/depth guards.
- [`src/game.js`](src/game.js): Action execution, systemic AI/physics event emission, locked arch enforcement.
- [`src/render.js`](src/render.js): Vine link-lines, travelling light pulses, `Chain × N` banner, Chain Log panel (`C` / `⚡`).
- [`src/audio.js`](src/audio.js): `playChainStep` rising semitone synthesis.
- [`src/solver.js`](src/solver.js): 0-1 BFS solver with chain, bridge, pillar, and locked-arch simulation.

---

## Technologies

- **HTML5 Canvas 2D** at a fixed `960×540` (16:9) logical resolution with letterboxing and `devicePixelRatio` capped at `2`.
- **Vanilla JavaScript (ES Modules)** with a `1/120 s` fixed-timestep physics loop and zero-allocation particle pool.
- **Web Audio API** for procedural sound effects, combined with a free background music track from Pixabay.
- **Vite** (`base: './'`) for static bundling compatible with GitHub Pages, Netlify, and Vercel.
- **Node.js Built-in Test Runner** (`node --test`) for unit tests, level validation, and a 0-1 BFS level solver.

---

## How to Run, Test, and Build

```bash
# Install dependencies
npm install

# Start local dev server (add --host to test on a phone on the same Wi-Fi)
npm run dev

# Run unit tests, level validator, and 12-level BFS solver
npm test

# Build static production bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Assumptions & Known Limitations

- **Debug shortcut**: Since `D` is bound to moving right, the debug overlay (`FPS`, hitboxes, tile grid, active rules) is toggled with `Shift+D`, `F3`, or `` ` ``.
- **Static BFS solver scope**: The 0-1 BFS solver in `src/solver.js` models static geometry, gates, thorns, and rule crossings without time-dependent drone/laser phasing, so levels with timed hazards (`level07`, `level08`, `level12`) or pure horizontal reflection (`level05`) emit expected par-comparison warnings.
- **Mobile fullscreen**: Fullscreen API availability depends on the mobile browser (iOS Safari restricts `requestFullscreen` on non-video elements).
- **Outfit animation frames**: `ila-blue`, `ila-violet`, and `ila-rainbow` include `idle.png`; movement/jump frames fall back to the default `ila/` frames or code-drawn vector fallbacks.

---

## AI and Asset Disclosure

- **Code**: AI assistance was used for code.
- **Images**: All images in `public/assets` were generated with ChatGPT image generation.
- **Audio**: All sound effects are synthesized in the browser using the Web Audio API; a free background music track (`public/assets/audio/bgm.mp3`) is used from Pixabay.
- **Libraries & Licences**:
  - **Vite** (MIT License) — development server and static bundler.
  - **Fredoka** (SIL Open Font License, optional Google Font with system-font fallback).
