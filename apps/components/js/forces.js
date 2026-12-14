// Explicit forces for the printing bench. Neither expression is a flat 100.
// Symbols: φ potential, σ electrical conductivity, χ electrical storage,
// ε posted electromagnetic pin, d distance in tiles, S structural strength,
// n stack height, P pressure received from conductive neighbours.

export const MAGNETIC_FORCE_FORMULA = "F_mag = φ · (σ / 100) · (χ · ε) / d²";

export const STACK_APART_FORCE_FORMULA =
  "F_apart = Σ (0.12 · explosive + 0.04 · reactivity) + P · (0.5 + 0.5 · (n − 1))";

export const NEIGHBOUR_PRESSURE_FORMULA =
  "P = (σ / 100) · (0.35 + 0.65 · φ) · (S / 20)";

export function magneticForce(potential, conductivity, storage, electromagnetic, distance) {
  const phi = Number(potential);
  const sigma = Number(conductivity);
  const chi = Number(storage);
  const epsilon = Number(electromagnetic);
  const d = Number(distance);
  if (!(d > 0)) return 0;
  return phi * (sigma / 100) * ((chi * epsilon) / (d * d));
}

export function neighbourPressure(conductivity, potential, structuralStrength) {
  const sigma = Number(conductivity);
  const phi = Number(potential);
  const strength = Number(structuralStrength);
  return (sigma / 100) * (0.35 + 0.65 * phi) * (strength / 20);
}

export function stackApartForce(tiles, receivedPressure) {
  const n = tiles.length;
  let sum = 0;
  for (const tile of tiles) {
    sum += 0.12 * Number(tile.explosive) + 0.04 * Number(tile.reactivity);
  }
  const pressure = Number(receivedPressure);
  if (n <= 0) return pressure;
  return sum + pressure * (0.5 + 0.5 * (n - 1));
}
