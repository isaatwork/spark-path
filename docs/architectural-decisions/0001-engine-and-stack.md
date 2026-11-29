# ADR 0001: Engine, stack, art style and real circuit solver

## Status

accepted

## Date

2026-11-29

## Context

The game has to teach electronics that transfer to real life and a Werkstudent job. If a level just checks "is the resistor in slot 3", the player learns the level, not the physics. The user is new to web dev, already lists Phaser in their stack (Phaser 4 is current), and wants it in the browser on laptop and phone, with a neon PCB look.

## Decision

Use Phaser 4 (latest; installed by the official npm package) + TypeScript + Vite, with a DOM overlay for text-heavy UI. A custom Modified Nodal Analysis solver in `src/sim` (pure TS, unit-tested) evaluates every circuit. It covers resistors, voltage sources with internal resistance, piecewise-linear diodes/LEDs, switches, voltage-controlled switches (MOSFET), and capacitors/inductors through fixed-step backward-Euler transients. Levels are data files whose goals are predicates over solver output. Art is code-drawn neon PCB.

## Consequences

### Positive

- Any correct circuit passes, and wrong ones fail for physical reasons, so the player learns the real behaviour.
- New worlds cost content (level data), not engine code.
- The solver can be tested against hand calculations.

### Negative

- Solver edge cases (floating nodes, ideal shorts) have to be handled, for example with tiny leak conductances and internal source resistance.
- Piecewise-linear diodes need iteration and are approximate (fine for learning).

## Alternatives considered

- **Per-level scripted outcomes:** rejected, because it teaches pattern matching instead of physics.
- **ngspice WASM:** rejected as too heavy, and opaque for a learner project.
- **Plain SVG without an engine:** rejected, because Phaser gives particles and juice cheaply.

## Related

- milestones/01-engine-and-basics.md
