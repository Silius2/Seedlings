Run `python3 -m http.server 8765` from the `apps` folder and open `http://127.0.0.1:8765/components/`. The chemistry bench stays at `http://127.0.0.1:8765/chemistry/`.

This is the component printing bench. One molecule is one square on an infinite lattice. Pick a molecule in the Molecule panel and place it. Posted conditions match the chemistry bench: temperature, pressure, electromagnetic pin, and mass scale, each with a scale on the scrollbar. Failure numbers are the tightest envelopes of the molecules on the lattice, plus electrical breakdown and shock. Adding or removing a molecule updates those numbers.

The timeline under the lattice plays at 1×, 2×, 4×, and 8×, out to 600 ticks. A tick is the smallest time unit inside a component. The left end is the initial state and the right end is the last simulated tick. Editing tiles is only at tick 0. Changing the conditions or the layout clears later ticks. Reset, to the left of Play, goes back to tick 0 and keeps the later ticks. Clear, at the top of the lattice, puts the working component back to an empty start. Undo puts a lattice edit back, from the Undo button or Ctrl+Z (Cmd+Z on a Mac). Cut and Copy use Ctrl+X and Ctrl+C.

Left click places the picked molecule. Right click deletes one tile, unless a blueprint is armed, in which case it only deselects. Shift and left click pans. The wheel zooms only while Shift is held.

Electricity, warp, strange matter, and flux sit under the timeline. Electricity is the applied current. Warp, Strange, and Flux each arm one inlet: a lattice click places it and the button stays selected, the same button again removes it, and a click anywhere else only puts the button down. Changing one of these while the run is playing marks that tick. If the playhead is earlier, that tick becomes the end and the run continues from there.

Electricity enters at (0,0) and settles through tiles that carry current. The current on that tile is `I(0,0) = λφ + Σ g(φ − φₙ)`, with `g = 2 g_a g_b / (g_a + g_b)`, `g = σ / 100`, and `λ = 0.002 (1 − χ / 100)`. Conductivity is what carries current from tile to tile. Storage holds the rest of the charge: a full store (`χ = 100`) does not vanish (`λ = 0`). When that current is higher than the applied current, the excess flows out and the field scales by `I_applied / I(0,0)`. A powered tile pulls a free magnetic tile from two squares away onto the nearer square, or pushes a touching one. The simulation moves that tile in the same tick. The lattice draws a short travel so the move can be seen. Structural tiles do not take that ride. Pushing a tile onto another stacks them. A stack sheds its top tile onto a deterministic empty neighbour unless every neighbour is filled, or the magnetic force through an empty neighbour is greater than the force pushing the stack apart.

```
F_mag = φ · (σ / 100) · (χ · ε) / d²
F_apart = Σ (0.12 · explosive + 0.04 · reactivity) + P · (0.5 + 0.5 · (n − 1))
P = (σ / 100) · (0.35 + 0.65 · φ) · (S / 20)
```

Tile roles come from the chemistry assay at the posted conditions. Conducts at electrical conductivity 40 or above, and a magnetic tile conducts too. Structural at strength 55 or above. Magnetic when storage times the electromagnetic pin is 24 or above and the tile is not structural. Flood marks for warp, strange matter, and flux are stored on cells and are not simulated. Inlets are separate from those marks: one of each kind, stored on the run, and not simulated. If any tile hits a failure condition, the whole component is unusable. A tile outside its envelope is drawn with a thick red outline.

Posted conditions and blueprints sit side by side under the lattice. Molecule stays to the right of that pair.

The Molecule window is the chemistry bench’s molecule window: the same list and the same search. A heading is a behaviour over 50 at 290 K, 1 bar, and pin 1, and a molecule can sit in more than one. Inside a heading the highest value is first. Anything under 50 in every behaviour sits in Common. Magnetivity is listed electrical storage times the pin, and it is drawn under electrical conductivity and electrical storage. A click here places the molecule on the lattice. The assay under it is the chemistry bench’s assay: the same labels, the same character, and the same behaviour. Open chemistry bench keeps this lattice where it is. That bench then shows Back to component design at the top. Blueprints keep a selection in folders, and a copy can be previewed on hover, placed with the left button, and dropped with the right button.

`node --test apps/components/js/world.test.js` from the repository root checks one tick of movement.
