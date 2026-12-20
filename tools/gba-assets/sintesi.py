"""Sceglie i metatile EM per una pianta di classi (prato, sentiero, albero...).

Il modello impara dai riferimenti decodificati (local-data) quali metatile compaiono in ogni
contesto di classi 5x5 e quali coppie di metatile stanno accanto. La sintesi è una «analogia di
immagini» discreta: per ogni cella sceglie una posizione dei riferimenti con lo stesso contesto,
preferendo quella che continua i vicini già scelti (coerenza) e rispetta le coppie osservate.
La disposizione viene dalla pianta; dai riferimenti vengono solo i raccordi fra metatile.

Gli alberi EM occupano 2x2 celle: la classe T porta con sé la fase (colonna sinistra/destra,
riga alta/bassa). Nei riferimenti la fase si ricava dalle adiacenze fra tile albero; nella
pianta dalla scomposizione delle zone T in blocchi 2x2.
"""
from __future__ import annotations

import json
import random
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

from classi import CLASSES, label
from metatile import Banks

HERE = Path(__file__).resolve().parent
DECODED = HERE.parents[1] / "local-data/riferimenti-mappe/emerald/decodifica"
CHARS = list(CLASSES)
CODES = {c: i for i, c in enumerate(CHARS)}
TREE = CODES["T"]
# Codici interni per le fasi dell'albero: T + (fase x, fase y).
PHASE = {(px, py): len(CHARS) + px + 2 * py for px in (0, 1) for py in (0, 1)}
UNKNOWN = -1
R = 2
OFFS = [(dy, dx) for dy in range(-R, R + 1) for dx in range(-R, R + 1)]
OFF3 = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
CENTER = len(OFFS) // 2
WEIGHTS = np.array([0.0 if (dy, dx) == (0, 0) else 1.0 / (abs(dy) + abs(dx)) for dy, dx in OFFS], dtype=np.float32)
GROUNDS = [".", "g", "s", "_", "p", ":", "~"]  # suoli dominanti possibili di una mappa
SIDES = (((0, -1), True, True), ((0, 1), True, False), ((-1, 0), False, True), ((1, 0), False, False))


def _windows(grid: np.ndarray, offs, fill=None):
    """Finestra per ogni cella: shape (H*W, len(offs)). Con fill=None i bordi si estendono."""
    H, W = grid.shape
    ys, xs = np.mgrid[0:H, 0:W]
    cols = []
    for dy, dx in offs:
        yy, xx = ys + dy, xs + dx
        v = grid[np.clip(yy, 0, H - 1), np.clip(xx, 0, W - 1)]
        if fill is not None:
            v = np.where((yy >= 0) & (yy < H) & (xx >= 0) & (xx < W), v, fill)
        cols.append(v.reshape(-1))
    return np.stack(cols, axis=1)


def _tree_regions(plan: list[list[str]]):
    H, W = len(plan), len(plan[0])
    seen, out = set(), []
    for y in range(H):
        for x in range(W):
            if plan[y][x] != "T" or (x, y) in seen:
                continue
            cells, todo = [], [(x, y)]
            seen.add((x, y))
            while todo:
                cx, cy = todo.pop()
                cells.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and plan[ny][nx] == "T":
                        seen.add((nx, ny))
                        todo.append((nx, ny))
            out.append(cells)
    return out


def tree_blocks(plan: list[list[str]]):
    """Scompone le zone T in blocchi 2x2 e restituisce la fase di ogni cella.

    Per ogni zona sceglie lo scostamento della griglia di passo 2 che copre più celle con alberi
    interi; fuori mappa conta come albero, così gli alberi tagliati dal bordo restano allineati.
    Le celle rimaste si coprono poi da sinistra in alto, completando i blocchi.
    """
    H, W = len(plan), len(plan[0])

    def tree_or_out(x, y):
        return not (0 <= x < W and 0 <= y < H) or plan[y][x] == "T"

    phase = {}
    for cells in _tree_regions(plan):
        region = set(cells)
        best = None
        for ox in (0, 1):
            for oy in (0, 1):
                tops = {(x - (x - ox) % 2, y - (y - oy) % 2) for x, y in cells}
                blocks = [(bx, by) for bx, by in tops
                          if all(tree_or_out(bx + dx, by + dy) for dx in (0, 1) for dy in (0, 1))]
                covered = sum(1 for bx, by in blocks for dx in (0, 1) for dy in (0, 1) if (bx + dx, by + dy) in region)
                # a parità, la griglia pari dei riferimenti
                key = (covered, ox == 0, oy == 0)
                if best is None or key > best[0]:
                    best = (key, blocks)
        for bx, by in sorted(best[1], key=lambda b: (b[1], b[0])):
            for dy in (0, 1):
                for dx in (0, 1):
                    xx, yy = bx + dx, by + dy
                    if 0 <= xx < W and 0 <= yy < H and (xx, yy) not in phase:
                        phase[xx, yy] = (dx, dy)
    # celle rimaste (zone che non si scompongono in blocchi interi): da sinistra in alto
    for y in range(H):
        for x in range(W):
            if plan[y][x] != "T" or (x, y) in phase:
                continue
            for dy in (0, 1):
                for dx in (0, 1):
                    xx, yy = x + dx, y + dy
                    if xx < W and yy < H and (xx, yy) not in phase:
                        plan[yy][xx] = "T"
                        phase[xx, yy] = (dx, dy)
    return phase


def _two_color(pairs: Counter, before_is_first: bool):
    """Fase 0/1 dei tile albero dalle adiacenze (grafo bipartito), orientata dai bordi."""
    adj = defaultdict(Counter)
    for (a, b), n in pairs.items():
        if a != b:
            adj[a][b] += n
            adj[b][a] += n
    color, comp = {}, {}
    for start in sorted(adj, key=lambda t: -sum(adj[t].values())):
        if start in color:
            continue
        color[start] = 0
        comp[start] = start
        stack = [start]
        while stack:
            u = stack.pop()
            for v, _ in adj[u].most_common():
                if v not in color:
                    color[v] = 1 - color[u]
                    comp[v] = start
                    stack.append(v)
    return color, comp


class Model:
    soft_phase = True
    phase_bonus = 3.0

    def __init__(self, primary: str, secondary: str):
        self.primary, self.secondary = primary, secondary
        self.banks = Banks(primary, secondary)
        self._train()
        self._index()

    def tile_char(self, banks: Banks, t: int) -> str:
        return label(banks, t)

    # ------------------------------------------------------------------ addestramento
    def _train(self):
        grids, maps = [], []
        for f in sorted(DECODED.glob("*.json")):
            d = json.loads(f.read_text(encoding="utf-8"))
            if d["primario"] != self.primary:
                continue
            same = d["secondario"] == self.secondary
            grid = np.array(d["celle"], dtype=np.int32)
            if not same:
                grid = np.where(grid >= 512, UNKNOWN, grid)
            grids.append(grid)
            maps.append({"slug": d["slug"], "w": int(grid.shape[1]), "h": int(grid.shape[0]), "own": same})
        # classe di ogni tile
        self.char = {}
        for g in grids:
            for v in np.unique(g):
                if v >= 0 and int(v) not in self.char:
                    self.char[int(v)] = label(self.banks, int(v))
        # fasi degli alberi
        ph, pv = Counter(), Counter()
        for g in grids:
            t = np.vectorize(lambda v: v >= 0 and self.char.get(int(v)) == "T")(g)
            for y, x in zip(*np.nonzero(t[:, :-1] & t[:, 1:])):
                ph[int(g[y, x]), int(g[y, x + 1])] += 1
            for y, x in zip(*np.nonzero(t[:-1, :] & t[1:, :])):
                pv[int(g[y, x]), int(g[y + 1, x])] += 1
        (cx, kx), (cy, ky) = _two_color(ph, True), _two_color(pv, True)
        # orientamento: la fase 0 è quella che ha più spesso un non-albero a sinistra (o sopra)
        # orientamento, componente per componente: nei riferimenti gli alberi stanno su una griglia di
        # passo 2 che parte da coordinate pari, quindi la fase 0 è quella che cade più spesso su x (o y) pari
        for color, comp, axis in ((cx, kx, 1), (cy, ky, 0)):
            score = defaultdict(Counter)
            for g in grids:
                for pos, v in np.ndenumerate(g):
                    if int(v) in color:
                        score[comp[int(v)]][color[int(v)] == pos[axis] % 2] += 1
            for k in color:
                sc = score[comp[k]]
                if sc[False] > sc[True]:
                    color[k] = 1 - color[k]
        # dove la parità del singolo tile è netta, vale più della colorazione (che può avere conflitti)
        par = defaultdict(Counter)
        for g in grids:
            for (y, x), v in np.ndenumerate(g):
                if int(v) in cx or int(v) in cy:
                    par[int(v)]["x", x % 2] += 1
                    par[int(v)]["y", y % 2] += 1
        for t, c in par.items():
            for color, axis in ((cx, "x"), (cy, "y")):
                a, b = c[axis, 0], c[axis, 1]
                if t in color and max(a, b) >= 0.58 * (a + b) and a + b >= 8:
                    color[t] = 0 if a > b else 1
        self.phase = {t: (cx[t], cy[t]) for t in self.char if self.char[t] == "T" and t in cx and t in cy}
        coarse, fine = [], []
        for g in grids:
            c = np.full(g.shape, UNKNOWN, dtype=np.int16)
            f = np.full(g.shape, UNKNOWN, dtype=np.int16)
            for (y, x), v in np.ndenumerate(g):
                if v >= 0:
                    f[y, x] = self.code(int(v))
                    c[y, x] = CODES[self.char[int(v)]]
            coarse.append(c)
            fine.append(f.reshape(-1))
        # finestre con classi grezze; la fase dell'albero vale solo per la cella centrale
        self.cw = np.concatenate([_windows(c, OFFS) for c in coarse]).astype(np.int16)
        self.fine = np.concatenate(fine)
        self.tw = np.concatenate([_windows(g, OFF3, fill=-2) for g in grids]).astype(np.int32)
        self.tile = np.concatenate([g.reshape(-1) for g in grids]).astype(np.int32)
        self.maps = maps

    def code(self, t: int) -> int:
        ch = self.char.get(t) or label(self.banks, t)
        if ch == "T" and t in self.phase:
            return PHASE[self.phase[t]]
        return CODES[ch]

    def _index(self):
        self.mw = np.array([m["w"] for m in self.maps])
        self.mh = np.array([m["h"] for m in self.maps])
        self.base = np.concatenate([[0], np.cumsum(self.mw * self.mh)[:-1]])
        self.which = np.repeat(np.arange(len(self.maps)), self.mw * self.mh)
        k3 = [OFFS.index(o) for o in OFF3]
        kplus = [OFFS.index(o) for o in [(-1, 0), (0, -1), (0, 0), (0, 1), (1, 0)]]
        self.k3, self.kplus = k3, kplus
        self.idx3, self.idxp, self.idx1 = defaultdict(list), defaultdict(list), defaultdict(list)
        self.own3, self.ownp = defaultdict(list), defaultdict(list)
        for g in np.nonzero(self.tile >= 0)[0]:
            row = self.cw[g]
            own = self.maps[self.which[g]]["own"]
            for idx, oidx, key in ((self.idx3, self.own3, row[k3]), (self.idxp, self.ownp, row[kplus])):
                (oidx if own else idx)[key.tobytes()].append(g)
            self.idx1[int(self.fine[g])].append(g)
        # affinità di terreno: su quale suolo compare di solito ogni tile (prato, cenere, sabbia, grotta...)
        ground_codes = np.array([CODES[c] for c in GROUNDS])
        near = np.stack([(self.cw == c).sum(1) for c in ground_codes], axis=1).astype(np.float64)
        valid = self.tile >= 0
        n_tiles = int(self.tile.max()) + 1
        acc = np.zeros((n_tiles, len(GROUNDS)))
        np.add.at(acc, self.tile[valid], near[valid])
        tot = acc.sum(1, keepdims=True)
        self.affinity = np.divide(acc, tot, out=np.zeros_like(acc), where=tot > 0)
        self.pairs_h, self.pairs_v = set(), set()
        self.freq = Counter()
        self.where = defaultdict(list)
        own_first = sorted(np.nonzero(self.tile >= 0)[0].tolist(), key=lambda g: not self.maps[self.which[g]]["own"])
        for g in own_first:
            if len(self.where[int(self.tile[g])]) < 4:
                self.where[int(self.tile[g])].append(g)
        for m, base in enumerate(self.base):
            w, h = self.mw[m], self.mh[m]
            g = self.tile[base:base + w * h].reshape(h, w)
            for a, c in zip(g[:, :-1].reshape(-1).tolist(), g[:, 1:].reshape(-1).tolist()):
                if a >= 0 and c >= 0:
                    self.pairs_h.add((a, c))
            for a, c in zip(g[:-1, :].reshape(-1).tolist(), g[1:, :].reshape(-1).tolist()):
                if a >= 0 and c >= 0:
                    self.pairs_v.add((a, c))
            self.freq.update(v for v in g.reshape(-1).tolist() if v >= 0)

    def family(self, t: int):
        return (self.banks.behavior(t), t >= 512)

    def shift(self, g, dy, dx):
        m = self.which[g]
        local = g - self.base[m]
        y, x = local // self.mw[m] + dy, local % self.mw[m] + dx
        if 0 <= y < self.mh[m] and 0 <= x < self.mw[m]:
            g2 = int(self.base[m] + y * self.mw[m] + x)
            if self.tile[g2] >= 0:
                return g2
        return None

    # ------------------------------------------------------------------ sintesi
    def plan_codes(self, plan: list[list[str]], fixed: dict):
        """Codici di classe della pianta (con le fasi degli alberi); i tile fissi danno la propria classe."""
        phase = tree_blocks(plan)
        H, W = len(plan), len(plan[0])
        cls = np.zeros((H, W), dtype=np.int16)
        fine = np.zeros((H, W), dtype=np.int16)
        for y in range(H):
            for x in range(W):
                if (y, x) in fixed:
                    fine[y, x] = self.code(fixed[y, x])
                    cls[y, x] = CODES[self.char.get(fixed[y, x]) or label(self.banks, fixed[y, x])]
                    continue
                cls[y, x] = CODES[plan[y][x]]
                fine[y, x] = PHASE[phase[x, y]] if plan[y][x] == "T" else cls[y, x]
        return cls, fine

    def synthesize(self, plan: list[str], fixed: dict[tuple[int, int], int] | None = None, seed=0, passes=3):
        rng = random.Random(seed)
        fixed = dict(fixed or {})
        grid = [list(row) for row in plan]
        cls, fine = self.plan_codes(grid, fixed)
        H, W = cls.shape
        tcw = _windows(cls, OFFS).reshape(H, W, -1)
        out = np.full((H, W), -1, dtype=np.int32)
        src = np.full((H, W), -1, dtype=np.int64)
        for (y, x), t in fixed.items():
            out[y, x] = t
            # anche i tile fissi hanno una posizione sorgente: così i vicini si raccordano in modo coerente
            occ = self.where.get(int(t))
            if occ:
                src[y, x] = occ[0]
        # suolo dominante della pianta: orienta lo stile di alberi e rocce (cenere, sabbia, prato...)
        counts = [(int((cls == CODES[c]).sum()), i) for i, c in enumerate(GROUNDS)]
        ground = max(counts)[1]
        top = max(np.log1p(n) for n in self.freq.values())
        prior = {t: np.log1p(n) / top for t, n in self.freq.items()}
        order = [(y, x) for y in range(H) for x in range(W) if (y, x) not in fixed]
        used = Counter()
        family = defaultdict(Counter)
        # primo passaggio: prima le celle di confine fra classi (il contesto dice lo stile), poi
        # l'interno delle masse uniformi, che eredita lo stile per coerenza
        uniform = {(y, x): bool((tcw[y, x] == cls[y, x]).all()) for y, x in order}
        first = sorted(order, key=lambda p: (uniform[p], p))
        for p in range(passes):
            for y, x in (first if p == 0 else order if p % 2 == 0 else order[::-1]):
                cands = set()
                for dy, dx in OFF3:
                    yy, xx = y + dy, x + dx
                    if (dy or dx) and 0 <= yy < H and 0 <= xx < W and src[yy, xx] >= 0:
                        g = self.shift(int(src[yy, xx]), -dy, -dx)
                        if g is not None:
                            cands.add(g)
                win = tcw[y, x]
                for idx, oidx, key in ((self.idx3, self.own3, win[self.k3]), (self.idxp, self.ownp, win[self.kplus])):
                    k = key.tobytes()
                    own, other = oidx.get(k, []), idx.get(k, [])
                    if own or other:
                        # prima i riferimenti dello stesso secondario, poi gli altri
                        cands.update(own if len(own) <= 40 else rng.sample(own, 40))
                        cands.update(other if len(other) <= 16 else rng.sample(other, 16))
                        break
                matched = cands
                if self.soft_phase and fine[y, x] != cls[y, x]:
                    # alberi: la fase della scomposizione è solo una preferenza (vedi sotto)
                    cands = np.array([g for g in matched if self.cw[g, CENTER] == cls[y, x]], dtype=np.int64)
                else:
                    cands = np.array([g for g in matched if self.fine[g] == fine[y, x]], dtype=np.int64)
                if len(cands) == 0 and fine[y, x] != cls[y, x]:
                    # nessun albero con questa fase nel contesto giusto: meglio un albero del contesto
                    # giusto con un'altra fase che un albero qualsiasi preso altrove
                    cands = np.array([g for g in matched if self.cw[g, CENTER] == cls[y, x]], dtype=np.int64)
                if len(cands) == 0:
                    pool = self.idx1.get(int(fine[y, x])) or self.idx1.get(int(cls[y, x]))
                    if not pool:
                        continue
                    own = [g for g in pool if self.maps[self.which[g]]["own"]]
                    pick = own if own else pool
                    cands = np.array(rng.sample(pick, min(64, len(pick))), dtype=np.int64)
                score = (self.cw[cands] == win).astype(np.float32) @ WEIGHTS
                neigh = np.array([out[y + dy, x + dx] if 0 <= y + dy < H and 0 <= x + dx < W else -3
                                  for dy, dx in OFF3])
                known = neigh >= 0
                known[4] = False
                if known.any():
                    score += 2.5 * (self.tw[cands][:, known] == neigh[known]).sum(1)
                tiles = self.tile[cands].tolist()
                for (dy, dx), horizontal, before in SIDES:
                    yy, xx = y + dy, x + dx
                    if not (0 <= yy < H and 0 <= xx < W) or out[yy, xx] < 0:
                        continue
                    n = int(out[yy, xx])
                    pairs = self.pairs_h if horizontal else self.pairs_v
                    score -= 6.0 * np.array([((n, t) if before else (t, n)) not in pairs for t in tiles])
                score += 0.4 * np.array([prior.get(t, 0) for t in tiles]) + 0.05 * np.array([rng.random() for _ in tiles])
                # coerenza di stile: meglio i tile già usati in questa mappa e la stessa famiglia
                # (comportamento e banco) già scelta per questa classe: un solo tipo di erba, acqua, recinto
                score += 0.6 * np.array([used.get(t, 0) > 0 for t in tiles])
                fams = family[int(fine[y, x])]
                if fams:
                    top_family = fams.most_common(1)[0][0]
                    score += 1.2 * np.array([self.family(t) == top_family for t in tiles])
                score += 1.5 * self.affinity[tiles, ground]
                if self.soft_phase and fine[y, x] != cls[y, x]:
                    score += self.phase_bonus * (self.fine[cands] == fine[y, x])
                # i riferimenti con lo stesso secondario hanno lo stile giusto (cenere, sabbia, grotta)
                score += 0.8 * np.array([self.maps[self.which[g]]["own"] for g in cands])
                best = int(np.argmax(score))
                if out[y, x] >= 0:
                    used[int(out[y, x])] -= 1
                    family[int(fine[y, x])][self.family(int(out[y, x]))] -= 1
                src[y, x] = cands[best]
                out[y, x] = tiles[best]
                used[tiles[best]] += 1
                family[int(fine[y, x])][self.family(tiles[best])] += 1
        return out, ["".join(r) for r in grid]

    # ------------------------------------------------------------------ misure
    def invalid_pairs(self, out: np.ndarray, skip=frozenset()):
        """Coppie adiacenti mai viste nei riferimenti. `skip`: celle (y, x) da ignorare (edifici)."""
        H, W = out.shape
        bad, total = [], 0
        for y in range(H):
            for x in range(W):
                if (y, x) in skip:
                    continue
                if x + 1 < W and (y, x + 1) not in skip:
                    total += 1
                    if (int(out[y, x]), int(out[y, x + 1])) not in self.pairs_h:
                        bad.append(((y, x), "h"))
                if y + 1 < H and (y + 1, x) not in skip:
                    total += 1
                    if (int(out[y, x]), int(out[y + 1, x])) not in self.pairs_v:
                        bad.append(((y, x), "v"))
        return bad, total
