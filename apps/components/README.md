Run `python3 -m http.server 8765` from the `apps` folder and open `http://127.0.0.1:8765/components/`. The chemistry bench stays at `http://127.0.0.1:8765/chemistry/`.

This is the component printing bench. One molecule is one square on an infinite lattice. Pick a molecule in the chemistry panel and place it. Posted conditions match the chemistry bench: temperature, pressure, electromagnetic pin, and mass scale, each with a scale on the scrollbar. Failure numbers are the tightest envelopes of the molecules on the lattice, plus electrical breakdown and shock. Adding or removing a molecule updates those numbers.

The timeline under the lattice plays at 1×, 2×, 4×, and 8×. The left end is the initial state and the right end is the last simulated second. Editing is only at second 0. Changing the conditions or the layout clears later seconds.

Electricity enters only at (0,0) and settles through conductive neighbours. A powered tile pulls a free magnetic tile from two squares away onto the nearer square, or pushes a touching one. Movement is instant. Structural tiles do not take that ride. Pushing a tile onto another stacks them. A stack sheds its top tile onto a deterministic empty neighbour unless every neighbour is filled, or the magnetic force through an empty neighbour is greater than the force pushing the stack apart.

```
F_mag = φ · (σ / 100) · (χ · ε) / d²
F_apart = Σ (0.12 · explosive + 0.04 · reactivity) + P · (0.5 + 0.5 · (n − 1))
P = (σ / 100) · (0.35 + 0.65 · φ) · (S / 20)
```

Tile roles come from the chemistry assay at the posted conditions. Conducts at electrical conductivity 40 or above. Structural at strength 55 or above. Magnetic when storage times the electromagnetic pin is 24 or above and the tile is not structural. Warp, strange matter, and flux marks are stored on cells and are not simulated. If any tile hits a failure condition, the whole component is unusable.

Open chemistry bench keeps this lattice where it is. That bench then shows Back to component design at the top. Blueprints keep a selection in folders, and a copy can be previewed on hover, placed with the left button, and dropped with the right button.

`node --test apps/components/js/world.test.js` from the repository root checks the second of movement.
