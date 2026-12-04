// Orbit view of a bond graph. No external renderer.
// Drag turns the molecule. The wheel zooms. Hovering a bond names its type.

const FAMILY_COLOR = {
  structural: "#d06a3c",
  conductive: "#d9a15a",
  energetic: "#e15b34",
  reactive: "#b5c36a",
  inert: "#9a9084",
  exotic: "#5eb0b2",
};

const BOND_COLOR = {
  "Covalent single": "#efe2cf",
  "Covalent double": "#4c8dff",
  "Covalent triple": "#c86bff",
  Ionic: "#3dbe7a",
  Metallic: "#e3a04a",
};

export function mountPreview(canvas, tip) {
  const ctx = canvas.getContext("2d");
  let yaw = 0.55;
  let pitch = 0.35;
  let distance = 7;
  let userZoom = 1;
  let model = emptyDraw();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let hover = null;

  function frame() {
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 320;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#120e0b";
    ctx.fillRect(0, 0, width, height);

    const projected = projectAll(width, height);
    const bonds = projected.bonds.slice().sort((a, b) => a.depth - b.depth);
    const atoms = projected.atoms.slice().sort((a, b) => a.depth - b.depth);
    for (const atom of atoms) drawAtom(atom, atom === hover);
    for (const bond of bonds) drawBond(bond, projected.atoms[bond.i], projected.atoms[bond.j], bond === hover);
    return projected;
  }

  function projectAll(width, height) {
    const cx = width / 2;
    const cy = height / 2;
    const scale = Math.min(width, height) * 0.42 * userZoom;
    const cam = distance;
    const atoms = model.atoms.map((atom) => {
      const p = project(atom.x, atom.y, atom.z, cam);
      return {
        ...atom,
        sx: cx + p.x * scale,
        sy: cy - p.y * scale,
        depth: p.z,
        sr: Math.max(12, Math.min(26, atom.radius * p.f * scale * 0.32)),
      };
    });
    const bonds = model.bonds.map((bond, index) => {
      const a = atoms[bond.i];
      const b = atoms[bond.j];
      return {
        ...bond,
        index,
        ax: a.sx,
        ay: a.sy,
        bx: b.sx,
        by: b.sy,
        depth: (a.depth + b.depth) / 2,
      };
    });
    return { atoms, bonds };
  }

  function project(x, y, z, cam) {
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const xr = x * cyaw + z * syaw;
    let zr = -x * syaw + z * cyaw;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const yr = y * cp - zr * sp;
    zr = y * sp + zr * cp;
    const f = 1 / (zr + cam);
    return { x: xr * f * 6.2, y: yr * f * 6.2, z: zr, f: f * 6.2 };
  }

  function drawBond(bond, from, to, active) {
    const color = BOND_COLOR[bond.label] || "#efe2cf";
    const dx = to.sx - from.sx;
    const dy = to.sy - from.sy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const ox = -uy;
    const oy = ux;
    let start = from.sr + 2;
    let end = len - to.sr - 2;
    if (end < start + 8) {
      const mid = len / 2;
      start = mid - 7;
      end = mid + 7;
    }
    const strands = bond.order === 3 ? [-4.2, 0, 4.2] : bond.order === 2 ? [-3, 3] : [0];
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.globalAlpha = active ? 1 : 0.95;
    for (const offset of strands) {
      ctx.lineWidth = active ? 5 : bond.kind === "metallic" ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(from.sx + ux * start + ox * offset, from.sy + uy * start + oy * offset);
      ctx.lineTo(from.sx + ux * end + ox * offset, from.sy + uy * end + oy * offset);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawAtom(atom, active) {
    const color = FAMILY_COLOR[atom.family] || "#d08a45";
    const r = atom.sr;
    const gradient = ctx.createRadialGradient(atom.sx - r * 0.35, atom.sy - r * 0.4, r * 0.15, atom.sx, atom.sy, r);
    gradient.addColorStop(0, "#fff6ea");
    gradient.addColorStop(0.45, color);
    gradient.addColorStop(1, "#1a120e");
    ctx.beginPath();
    ctx.fillStyle = gradient;
    ctx.arc(atom.sx, atom.sy, r, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = "#f4ecdc";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = "#1a120e";
    ctx.font = `${Math.max(9, Math.min(12, r * 0.7))}px "Iowan Old Style", Palatino, Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = atom.name.length > 9 ? atom.name.slice(0, 8) : atom.name;
    ctx.fillText(label, atom.sx, atom.sy + 0.5);
  }

  function paint() {
    frame();
  }

  function hit(x, y) {
    const projected = frame();
    let best = null;
    let bestDist = 10;
    for (const bond of projected.bonds) {
      const dist = distanceToSegment(x, y, bond.ax, bond.ay, bond.bx, bond.by);
      if (dist < bestDist) {
        bestDist = dist;
        best = bond;
      }
    }
    if (best) return best;
    for (const atom of projected.atoms) {
      const dist = Math.hypot(x - atom.sx, y - atom.sy);
      if (dist <= atom.sr + 2) return atom;
    }
    return null;
  }

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (dragging) {
      yaw += (event.clientX - lastX) * 0.008;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + (event.clientY - lastY) * 0.008));
      lastX = event.clientX;
      lastY = event.clientY;
      hideTip();
      paint();
      return;
    }
    hover = hit(x, y);
    paint();
    if (hover && hover.label) {
      tip.hidden = false;
      tip.textContent = hover.label;
      tip.style.left = `${x + 12}px`;
      tip.style.top = `${y + 12}px`;
    } else if (hover && hover.name) {
      tip.hidden = false;
      tip.textContent = hover.name;
      tip.style.left = `${x + 12}px`;
      tip.style.top = `${y + 12}px`;
    } else {
      hideTip();
    }
  });
  canvas.addEventListener("pointerleave", () => {
    hover = null;
    hideTip();
    paint();
  });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    userZoom = Math.max(0.45, Math.min(3.2, userZoom * (event.deltaY > 0 ? 0.92 : 1.08)));
    paint();
  }, { passive: false });

  function hideTip() {
    tip.hidden = true;
    tip.textContent = "";
  }

  function show(next, { refit } = {}) {
    model = next && next.atoms ? next : emptyDraw();
    if (refit) {
      userZoom = 1;
      distance = fitDistance(model);
    }
    hover = null;
    hideTip();
    paint();
  }

  const observer = new ResizeObserver(() => paint());
  observer.observe(canvas);
  paint();
  return { show };
}

function emptyDraw() {
  return { atoms: [], bonds: [] };
}

function fitDistance(model) {
  let radius = 0.6;
  for (const atom of model.atoms) {
    radius = Math.max(radius, Math.hypot(atom.x, atom.y, atom.z) + atom.radius);
  }
  return Math.max(6.5, radius * 3.3);
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
