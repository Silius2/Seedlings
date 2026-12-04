// Several molecules in one view. Each spins on its own.
// The camera fits when a molecule is added or removed. There is no scroll zoom.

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
  let molecules = [];
  let scales = new Map();
  let dragging = false;
  let dragIndex = -1;
  let lastX = 0;
  let lastY = 0;
  let hover = null;
  let projected = { atoms: [], bonds: [], cells: [] };

  function frame(time) {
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
    projected = projectAll(width, height, time || 0);
    const atoms = projected.atoms.slice().sort((a, b) => a.depth - b.depth);
    const bonds = projected.bonds.slice().sort((a, b) => a.depth - b.depth);
    for (const atom of atoms) drawAtom(atom, atom === hover);
    for (const bond of bonds) drawBond(bond, bond === hover);
    for (const cell of projected.cells) drawCellLabel(cell);
    if (molecules.length === 0) {
      ctx.fillStyle = "#b7aa9a";
      ctx.font = "16px \"Iowan Old Style\", Palatino, Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Assemble a formula and a mass.", width / 2, height / 2);
    }
    canvas.dataset.molecules = String(molecules.length);
    molecules.forEach((molecule, index) => {
      canvas.dataset[`yaw${index}`] = pose(molecule, index, time || 0).yaw.toFixed(3);
    });
  }

  function projectAll(width, height, time) {
    const cells = cellsFor(molecules.length, width, height);
    const atoms = [];
    const bonds = [];
    const drawn = [];
    molecules.forEach((molecule, index) => {
      const cell = cells[index];
      const spin = pose(molecule, index, time);
      const span = spanOf(molecule);
      if (!scales.has(molecule.key)) scales.set(molecule.key, (Math.min(cell.w, cell.h) * 0.26) / span);
      const scale = scales.get(molecule.key);
      const placed = molecule.atoms.map((atom) => {
        const p = project(atom.x, atom.y, atom.z, spin);
        return {
          ...atom,
          sx: cell.cx + p.x * scale,
          sy: cell.cy - p.y * scale,
          depth: p.z,
          sr: Math.max(8, Math.min(cell.w * 0.14, atom.radius * p.f * scale * 0.5)),
          molecule: index,
        };
      });
      atoms.push(...placed);
      for (const bond of molecule.bonds) {
        const from = placed[bond.i];
        const to = placed[bond.j];
        bonds.push({
          ...bond,
          ax: from.sx,
          ay: from.sy,
          bx: to.sx,
          by: to.sy,
          fromR: from.sr,
          toR: to.sr,
          depth: (from.depth + to.depth) / 2,
          molecule: index,
        });
      }
      let top = Infinity;
      let bottom = -Infinity;
      for (const atom of placed) {
        top = Math.min(top, atom.sy - atom.sr);
        bottom = Math.max(bottom, atom.sy + atom.sr);
      }
      drawn.push({
        cx: cell.cx,
        warnY: top - 6,
        labelY: bottom + 4,
        label: molecule.label,
        warn: molecule.warn,
        massText: molecule.massText,
      });
    });
    return { atoms, bonds, cells: drawn };
  }

  function project(x, y, z, spin) {
    const cyaw = Math.cos(spin.yaw);
    const syaw = Math.sin(spin.yaw);
    const xr = x * cyaw + z * syaw;
    let zr = -x * syaw + z * cyaw;
    const cp = Math.cos(spin.pitch);
    const sp = Math.sin(spin.pitch);
    const yr = y * cp - zr * sp;
    zr = y * sp + zr * cp;
    const f = 1 / (zr + 6.2);
    return { x: xr * f * 6.2, y: yr * f * 6.2, z: zr, f: f * 6.2 };
  }

  function drawBond(bond, active) {
    const color = BOND_COLOR[bond.label] || "#efe2cf";
    const dx = bond.bx - bond.ax;
    const dy = bond.by - bond.ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const ox = -uy;
    const oy = ux;
    let start = bond.fromR + 2;
    let end = len - bond.toR - 2;
    if (end < start + 6) {
      const mid = len / 2;
      start = mid - 6;
      end = mid + 6;
    }
    const strands = bond.order === 3 ? [-3.6, 0, 3.6] : bond.order === 2 ? [-2.6, 2.6] : [0];
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.globalAlpha = active ? 1 : 0.95;
    for (const offset of strands) {
      ctx.lineWidth = active ? 4.5 : bond.kind === "metallic" ? 3.6 : 2.8;
      ctx.beginPath();
      ctx.moveTo(bond.ax + ux * start + ox * offset, bond.ay + uy * start + oy * offset);
      ctx.lineTo(bond.ax + ux * end + ox * offset, bond.ay + uy * end + oy * offset);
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
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#f4ecdc";
      ctx.stroke();
    }
    ctx.fillStyle = "#1a120e";
    ctx.font = `${Math.max(8, Math.min(12, r * 0.62))}px "Iowan Old Style", Palatino, Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(atom.name.length > 8 ? atom.name.slice(0, 7) : atom.name, atom.sx, atom.sy);
  }

  function drawCellLabel(cell) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#f4ecdc";
    ctx.font = "13px \"Iowan Old Style\", Palatino, Georgia, serif";
    ctx.textBaseline = "top";
    const caption = cell.massText ? `${cell.label} · ${cell.massText}` : cell.label;
    ctx.fillText(caption, cell.cx, cell.labelY);
    if (cell.warn === "unstable" || cell.warn === "impossible") {
      ctx.font = "bold 13px \"Iowan Old Style\", Palatino, Georgia, serif";
      ctx.fillStyle = cell.warn === "impossible" ? "#e7b2a6" : "#f0c14a";
      ctx.textBaseline = "bottom";
      ctx.fillText(cell.warn === "impossible" ? "Molecule impossible" : "Molecule unstable", cell.cx, cell.warnY);
    }
  }

  function tick(time) {
    frame(time);
    requestAnimationFrame(tick);
  }

  function cellAt(x, y) {
    return projected.cells.findIndex((cell) => x >= cell.left && x <= cell.right && y >= cell.top && y <= cell.bottom);
  }

  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    dragging = true;
    dragIndex = cellAt(event.clientX - rect.left, event.clientY - rect.top);
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
    dragIndex = -1;
  });
  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (dragging) {
      const target = dragIndex >= 0 ? molecules[dragIndex] : null;
      const list = target ? [target] : molecules;
      for (const molecule of list) {
        molecule.yawHold += (event.clientX - lastX) * 0.01;
        molecule.pitchHold = Math.max(-1.1, Math.min(1.1, molecule.pitchHold + (event.clientY - lastY) * 0.01));
      }
      lastX = event.clientX;
      lastY = event.clientY;
      hideTip();
      return;
    }
    hover = hit(x, y);
    if (hover && hover.label) showTip(hover.label, x, y);
    else if (hover && hover.name) showTip(hover.name, x, y);
    else hideTip();
  });
  canvas.addEventListener("pointerleave", () => {
    if (!dragging) {
      hover = null;
      hideTip();
    }
  });

  function hit(x, y) {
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
      if (Math.hypot(x - atom.sx, y - atom.sy) <= atom.sr + 2) return atom;
    }
    return null;
  }

  function showTip(text, x, y) {
    tip.hidden = false;
    tip.textContent = text;
    tip.style.left = `${x + 12}px`;
    tip.style.top = `${y + 12}px`;
  }

  function hideTip() {
    tip.hidden = true;
    tip.textContent = "";
  }

  function show(next, { refit } = {}) {
    const incoming = Array.isArray(next) ? next : [];
    const previous = new Map(molecules.map((molecule) => [molecule.key, molecule]));
    molecules = incoming.map((molecule, index) => {
      const kept = previous.get(molecule.key);
      return {
        ...molecule,
        yawHold: kept ? kept.yawHold : index * 0.8,
        pitchHold: kept ? kept.pitchHold : 0.35,
      };
    });
    if (refit) fitScales();
    hover = null;
    hideTip();
  }

  function fitScales() {
    scales = new Map();
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 320;
    const cells = cellsFor(molecules.length, width, height);
    molecules.forEach((molecule, index) => {
      const cell = cells[index];
      scales.set(molecule.key, (Math.min(cell.w, cell.h) * 0.26) / spanOf(molecule));
    });
  }

  const observer = new ResizeObserver(() => {
    if (molecules.length) fitScales();
  });
  observer.observe(canvas);
  requestAnimationFrame(tick);
  return { show };
}

function pose(molecule, index, time) {
  const speed = 0.55 + (index % 4) * 0.28;
  const sign = index % 2 === 0 ? 1 : -1;
  return {
    yaw: molecule.yawHold + sign * time * 0.001 * speed,
    pitch: molecule.pitchHold + Math.sin(time * 0.001 * (0.35 + index * 0.2) + index) * 0.28,
  };
}

function spanOf(molecule) {
  let radius = 0.45;
  for (const atom of molecule.atoms) {
    radius = Math.max(radius, Math.hypot(atom.x, atom.y, atom.z) + atom.radius);
  }
  return radius;
}

function cellsFor(count, width, height) {
  if (count <= 0) return [];
  const wide = width > height * 1.15;
  const cols = count === 1 ? 1 : wide ? Math.min(count, 4) : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cellW = width / cols;
  const cellH = height / rows;
  const cells = [];
  for (let index = 0; index < count; index += 1) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    cells.push({
      cx: cellW * col + cellW / 2,
      cy: cellH * row + cellH / 2,
      left: cellW * col,
      right: cellW * (col + 1),
      top: cellH * row,
      bottom: cellH * (row + 1),
      w: cellW,
      h: cellH,
    });
  }
  return cells;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
