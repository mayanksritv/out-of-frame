# Out of Frame

> **Play Online (Desktop & Mobile):** [https://out-of-frame-jet.vercel.app/](https://out-of-frame-jet.vercel.app/)

A 2D puzzle-platformer built for desktop and mobile browsers for **Out of Bounds — Round 2**. Guide **Ila**, a young trail-keeper with a lantern, through 12 forest rooms to the glowing exit arch. The edge of the screen is a doorway: walking off an open edge wraps Ila to the opposite side while reshaping the forest's rules.

| | |
| --- | --- |
| **Play the game** | https://out-of-frame-jet.vercel.app/ |
| **Source code** | https://github.com/YOUR-USERNAME/YOUR-REPO *(replace with your repository link)* |
| **Team** | **CtrlAltDefeat** |
| **Members** | Mayank Srivastava (GitHub: `mayanksritv`) |
| **Selected concept** | Out of Frame, a nature puzzle-platformer for desktop and mobile browsers |
| **Special mechanism** | **Path A: The Domino Protocol**, see [below](#special-mechanism-the-domino-protocol-path-a) |

## Try It in 60 Seconds (for judges)

1. Open the live link on a desktop or phone browser (phones: landscape). Walk Ila off an edge door on the homepage, or tap **Play**.
2. **Room 1** teaches movement. In **Room 2**, press the amber button and watch a chain run: the gate opens, a vine bridge grows, the beetle wakes and a shard lights.
3. Press **`C`** (or the **⚡** button on touch) to open the **Chain Log**. It lists each step of the chain with its system tag, depth and timing.
4. In **Room 3**, walk off the **left edge**: gravity flips, a ceiling shard ignites, the laser turns off and the exit arch unlocks, all from one action.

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

**Chosen path:** Path A, *The Domino Protocol*. Only this one special mechanism is implemented (Path B, *The Shadow Rule*, is not used).

**Requirement:** *"Implement a dynamic chain-reaction system where one player action triggers at least three connected consequences involving interconnected gameplay systems."*

> **Contest Challenge — PATH A: THE DOMINO PROTOCOL**
> *"Every action has a consequence. Every consequence changes the game."*
> When a player performs an action, it triggers a series of connected consequences across interconnected gameplay systems that reshape how the game is played further.

### Contest Requirements Checklist
- **At least three gameplay systems interconnected**: Every room chain (Rooms 2–12) connects at least three of `PHYSICS`, `HAZARDS`, `STRUCTURE`, and `PROGRESSION` (verified by automated unit tests in `tests/chain.test.js`).
- **One player action triggers at least three connected consequences**: Crossing an open edge, pressing a button, or lighting a rule pillar triggers sequential `on → after → do → emit` cascades with visible travelling light pulses and rising tones.
- **Same action produces different outcomes depending on game situation**: `when` conditions, Mist Hollow (`0.4×` world-time delay scaling = `2.5×` chain duration), Still Water (mirrored endpoints/branches), and Upside-Down Canopy (ceiling-side bridge growth) change how the same action resolves.
- **Consequences affect future gameplay & strategy**: Timed bridges (`5 s` / `8 s`), awakened/accelerated/sleeping beetle drones, `6 s`–`10 s` laser windows, chain-locked exit arches (`exitRequiresChain`), and Room 12's 10-second 3-pillar resonance force strategic ordering and timing.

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

## How the Game Meets the Judging Criteria

| Criterion | What to look at |
| --- | --- |
| **Gameplay and Player Experience** | 12 rooms that teach one rule at a time, par and ring scoring, an edge-door homepage that teaches the mechanic before play, desktop and phone support |
| **Creativity and Originality** | The screen edge is the door and the menus follow the same idea; four rules that reshape the same room; chain reactions across several systems |
| **Technical Execution and Functionality** | Fixed-timestep physics, event-driven chain engine, 12-level solver and unit tests, adaptive quality for phones, hosted static build |
| **Game Design and Mechanics** | Four modular rules, a cap on active rules per room, par scoring, chains that react to the active rules |
| **Visual Design and Usability** | A different theme for each of the 12 rooms, rule icons plus names (never colour alone), keyboard, touch and gamepad support, reduced motion |
| **Completeness and Polish** | Homepage, Forest Trail map, How It Works, Settings, Credits, Outfits, pause, Chain Log, documentation and disclosure |

---

## Technologies & Architecture

- **HTML5 Canvas 2D** at a fixed `960×540` (16:9) logical resolution with letterboxing and `devicePixelRatio` capped at `2` (no `ctx.filter`, iOS Safari safe).
- **Vanilla JavaScript (ES Modules)** with a `1/120 s` fixed-timestep physics loop, offscreen-cached backgrounds/tiles, and zero-allocation particle pools (~135 KB production bundle).
- **Web Audio API** for procedural sound effects, combined with a free background music track from Pixabay.
- **Vite** (`base: './'`) for static bundling compatible with GitHub Pages, Netlify, and Vercel.
- **Node.js Built-in Test Runner** (`node --test`) — **30/30** unit, chain, validator, UI, and 12-level BFS solver tests passing.

| Module | Responsibility |
| --- | --- |
| [`src/game.js`](src/game.js) | Fixed-timestep loop, state machine, collision/chain orchestration |
| [`src/physics.js`](src/physics.js) | Pure AABB physics, coyote time, jump buffer, variable jump |
| [`src/realities.js`](src/realities.js) | Modular edge rules, `maxActive`, mirror column mapping |
| [`src/chain.js`](src/chain.js) | Path A Domino Protocol event bus, `when` conditions, world-time delays |
| [`src/level.js`](src/level.js) & [`src/solver.js`](src/solver.js) | JSON level loader, validator, and 0-1 BFS par/chain solver |
| [`src/title.js`](src/title.js) & [`src/ui.js`](src/ui.js) | Edge-door homepage, Forest Trail map, How It Works, Settings, Credits |
| [`src/render.js`](src/render.js), [`src/scenery.js`](src/scenery.js), [`src/themes.js`](src/themes.js) | 12 room themes, cached tiles/layers, lighting, particles, HUD |
| [`src/anim.js`](src/anim.js) | Tweens, springs, timelines, and `AdaptiveQuality` monitor |
| [`src/input.js`](src/input.js), [`src/audio.js`](src/audio.js), [`src/storage.js`](src/storage.js) | Keyboard/touch/gamepad input, Web Audio SFX + BGM, `localStorage` save |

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

## Development Process

The game was built during the 12-hour Round 2 window on 29 November 2026 (9:00 AM to 9:00 PM IST). The commit history in this repository shows the work in small steps, and the special mechanism was added after the 3:00 PM reveal.

---

## Assumptions & Known Limitations

- **Debug shortcut**: Since `D` is bound to moving right, the debug overlay (`FPS`, hitboxes, tile grid, active rules) is toggled with `Shift+D`, `F3`, or `` ` ``.
- **Static BFS solver scope**: The 0-1 BFS solver in `src/solver.js` models static geometry, gates, thorns, and rule crossings without time-dependent drone/laser phasing, so levels with timed hazards (`level07`, `level08`, `level12`) or pure horizontal reflection (`level05`) emit expected par-comparison warnings.
- **Mobile fullscreen**: Fullscreen API availability depends on the mobile browser (iOS Safari restricts `requestFullscreen` on non-video elements).
- **Outfit animation frames**: `ila-blue`, `ila-violet`, and `ila-rainbow` include `idle.png`; movement/jump frames fall back to the default `ila/` frames or code-drawn vector fallbacks.

---

## AI and Asset Disclosure

### AI assistance (significant)
- **Gemini**: used for coding (generating and editing the game code), which the team reviewed, tested and integrated.
- **Claude (Anthropic)**: used for game design planning, prompt writing, and drafting documentation including this README.
- **ChatGPT (image generation)**: all images in `public/assets` (Ila and her poses, backgrounds, props, tiles, icons, badges and the logo) were generated with ChatGPT, then sliced, resized and arranged by the team.
- Gameplay decisions, testing and final integration were done by the team.

### Audio
- All sound effects are synthesized in the browser with the Web Audio API.
- Background music `public/assets/audio/bgm.mp3`: **TRACK TITLE** by **ARTIST**, from Pixabay https://pixabay.com/sound-effects/musical-game-music-loop-6-144641/, used under the Pixabay Content Licence.

### Libraries, fonts and other third-party assets

| Item | Source | Licence | Used for |
| --- | --- | --- | --- |
| Vite | https://vitejs.dev | MIT | Development server and static bundler |
| Fredoka (optional Google Font, with system-font fallback) | Google Fonts | SIL Open Font License | UI text |
| Background music (see above) | Pixabay | Pixabay Content Licence | Menu and in-game music |

No other third-party code, art or sound is used. The in-game Credits screen shows the same disclosure.
