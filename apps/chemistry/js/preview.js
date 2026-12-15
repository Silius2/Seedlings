// Several molecules in one view. They stay still until dragged.
// A drag turns only the molecule under the pointer.
// A click on a bond removes it. A click on two atoms adds one.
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
  "Covalent single": "#d7e7f2",
  "Covalent double": "#4c8dff",
  "Covalent triple": "#c86bff",
  Ionic: "#3dbe7a",
  Metallic: "#e3a04a",
};

export function mountPreview(canvas, tip, onPick) {
  const ctx = canvas.getContext("2d");
  let molecules = [];
  let scales = new Map();
  let dragging = false;
  let dragIndex = -1;
  let lastX = 0;
  let lastY = 0;
  let dragDistance = 0;
  let hover = null;
  let projected = { atoms: [], bonds: [], cells: [] };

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
    const field = getComputedStyle(document.documentElement).getPropertyValue("--field").trim() || "#071422";
    const muted = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim() || "#a9c3d4";
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, width, height);
    projected = projectAll(width, height);
    const atoms = projected.atoms.slice().sort((a, b) => a.depth - b.depth);
    const bonds = projected.bonds.slice().sort((a, b) => a.depth - b.depth);
    for (const atom of atoms) drawAtom(atom, atom === hover);
    for (const bond of bonds) drawBond(bond, bond === hover);
    for (const cell of projected.cells) drawCellLabel(cell);
    if (molecules.length === 0) {
      ctx.fillStyle = muted;
      ctx.font = "16px Inter, \"Noto Sans\", sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Assemble a formula and a mass.", width / 2, height / 2);
    }
    canvas.dataset.molecules = String(molecules.length);
    molecules.forEach((molecule, index) => {
      canvas.dataset[`yaw${index}`] = molecule.yawHold.toFixed(3);
      canvas.dataset[`pitch${index}`] = molecule.pitchHold.toFixed(3);
    });
  }

  function projectAll(width, height) {
    const cells = cellsFor(molecules.length, width, height);
    const atoms = [];
    const bonds = [];
    const drawn = [];
    molecules.forEach((molecule, index) => {
      const cell = cells[index];
      const spin = pose(molecule);
      const span = spanOf(molecule);
      if (!scales.has(molecule.key)) scales.set(molecule.key, (Math.min(cell.w, cell.h) * 0.26) / span);
      const scale = scales.get(molecule.key);
      const placed = molecule.atoms.map((atom, atomIndex) => {
        const p = project(atom.x, atom.y, atom.z, spin);
        return {
          ...atom,
          index: atomIndex,
          armed: molecule.armedIndex === atomIndex,
          sx: cell.cx + p.x * scale,
          sy: cell.cy - p.y * scale,
          depth: p.z,
          sr: Math.max(8, Math.min(cell.w * 0.14, atom.radius * p.f * scale * 0.5)),
          molecule: index,
        };
      });
      atoms.push(...placed);
      const pushBond = (bond, ghost) => {
        const from = placed[bond.i];
        const to = placed[bond.j];
        const shift = ghost ? 18 : 0;
        bonds.push({
          ...bond,
          ax: from.sx + shift,
          ay: from.sy + shift * 0.65,
          bx: to.sx + shift,
          by: to.sy + shift * 0.65,
          fromR: from.sr,
          toR: to.sr,
          depth: (from.depth + to.depth) / 2 + (ghost ? 0.2 : 0),
          molecule: index,
          ghost,
        });
      };
      for (const bond of molecule.bonds) pushBond(bond, false);
      if (molecule.lattice) {
        for (const bond of molecule.bonds) pushBond(bond, true);
      }
      let bottom = -Infinity;
      for (const atom of placed) bottom = Math.max(bottom, atom.sy + atom.sr);
      drawn.push({
        cx: cell.cx,
        left: cell.left,
        right: cell.right,
        top: cell.top,
        bottom: cell.bottom,
        w: cell.w,
        h: cell.h,
        labelY: bottom + 4,
        label: molecule.lattice ? `${molecule.label} lattice` : molecule.label,
        massText: molecule.massText,
        selected: Boolean(molecule.selected),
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
    const color = BOND_COLOR[bond.label] || "#d7e7f2";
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
    ctx.globalAlpha = bond.ghost ? 0.38 : active ? 1 : 0.95;
    ctx.setLineDash(bond.ghost ? [4, 4] : []);
    for (const offset of strands) {
      ctx.lineWidth = active ? 4.5 : bond.kind === "metallic" ? 3.6 : 2.8;
      ctx.beginPath();
      ctx.moveTo(bond.ax + ux * start + ox * offset, bond.ay + uy * start + oy * offset);
      ctx.lineTo(bond.ax + ux * end + ox * offset, bond.ay + uy * end + oy * offset);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function drawAtom(atom, active) {
    const color = FAMILY_COLOR[atom.family] || "#d08a45";
    const r = atom.sr;
    const gradient = ctx.createRadialGradient(atom.sx - r * 0.35, atom.sy - r * 0.4, r * 0.15, atom.sx, atom.sy, r);
    gradient.addColorStop(0, "#f7fbff");
    gradient.addColorStop(0.45, color);
    gradient.addColorStop(1, "#071422");
    ctx.beginPath();
    ctx.fillStyle = gradient;
    ctx.arc(atom.sx, atom.sy, r, 0, Math.PI * 2);
    ctx.fill();
    if (active || atom.armed) {
      ctx.lineWidth = atom.armed ? 2.5 : 1.5;
      ctx.strokeStyle = atom.armed ? "#3ad0e6" : "#eef7ff";
      ctx.stroke();
    }
    ctx.fillStyle = "#06111c";
    ctx.font = `${Math.max(8, Math.min(12, r * 0.62))}px Inter, "Noto Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(atom.name.length > 8 ? atom.name.slice(0, 7) : atom.name, atom.sx, atom.sy);
  }

  function drawCellLabel(cell) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#eef7ff";
    ctx.font = "13px Inter, \"Noto Sans\", sans-serif";
    ctx.textBaseline = "top";
    const caption = cell.massText ? `${cell.label} · ${cell.massText}` : cell.label;
    ctx.fillText(caption, cell.cx, cell.labelY);
    if (cell.selected) {
      ctx.strokeStyle = "#3ad0e6";
      ctx.lineWidth = 1;
      ctx.strokeRect(cell.left + 6, cell.top + 6, Math.max(0, cell.w - 12), Math.max(0, cell.h - 12));
    }
  }

  function cellAt(x, y) {
    return projected.cells.findIndex((cell) => x >= cell.left && x <= cell.right && y >= cell.top && y <= cell.bottom);
  }

  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    dragIndex = cellAt(event.clientX - rect.left, event.clientY - rect.top);
    dragging = dragIndex >= 0;
    dragDistance = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    if (dragging) canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (dragging && dragDistance < 5 && dragIndex >= 0 && molecules[dragIndex] && onPick) {
      const rect = canvas.getBoundingClientRect();
      const target = hit(event.clientX - rect.left, event.clientY - rect.top);
      const key = molecules[dragIndex].key;
      if (target && target.label && !target.ghost && target.molecule === dragIndex) {
        onPick({ key, action: "remove", i: target.i, j: target.j });
      } else if (target && target.name && target.molecule === dragIndex) {
        onPick({ key, action: "atom", index: target.index });
      } else {
        onPick({ key, action: "assay" });
      }
    }
    dragging = false;
    dragIndex = -1;
  });
  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (dragging && dragIndex >= 0 && molecules[dragIndex]) {
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      dragDistance += Math.abs(dx) + Math.abs(dy);
      const molecule = molecules[dragIndex];
      molecule.yawHold += dx * 0.01;
      molecule.pitchHold = Math.max(-1.1, Math.min(1.1, molecule.pitchHold + dy * 0.01));
      lastX = event.clientX;
      lastY = event.clientY;
      hideTip();
      frame();
      return;
    }
    hover = hit(x, y);
    if (hover && hover.ghost) hideTip();
    else if (hover && hover.label) {
      const occupancy = Number.isFinite(hover.occupancy) ? ` · occupancy ${hover.occupancy.toFixed(2)}` : "";
      showTip(`${hover.label} · order ${hover.order}${occupancy}`, x, y);
    }
    else if (hover && hover.name) showTip(hover.name, x, y);
    else hideTip();
    frame();
  });
  canvas.addEventListener("pointerleave", () => {
    if (!dragging) {
      hover = null;
      hideTip();
      frame();
    }
  });

  function hit(x, y) {
    for (const atom of projected.atoms) {
      if (Math.hypot(x - atom.sx, y - atom.sy) <= atom.sr + 2) return atom;
    }
    let best = null;
    let bestDist = 10;
    for (const bond of projected.bonds) {
      if (bond.ghost) continue;
      const dist = distanceToSegment(x, y, bond.ax, bond.ay, bond.bx, bond.by);
      if (dist < bestDist) {
        bestDist = dist;
        best = bond;
      }
    }
    return best;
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
    frame();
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
    frame();
  });
  observer.observe(canvas);
  frame();
  return { show };
}

function pose(molecule) {
  return { yaw: molecule.yawHold, pitch: molecule.pitchHold };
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
