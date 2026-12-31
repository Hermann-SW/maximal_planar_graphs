/**
 * @file js/horvert.js
 * @description Linear-time st-DFS (st-Numbering / Bipolar Orientation) and
 *   Horvert Planar Embedding (Visibility Representation) of a maximal planar graph.
 *
 * References:
 *   - Even & Tarjan (1976), Tarjan (1986), Brandes (2002): Linear-time st-numbering
 *     via DFS preorder + lowpoint + signed doubly linked list ("st-DFS").
 *   - Otten & van Wijk (1978), Rosenstiehl & Tarjan (1986), Tamassia & Tollis (1986):
 *     Horvert / visibility representations mapping every vertex v to a horizontal
 *     segment at row y(v) = st(v) and every edge e = (u -> v) to a vertical segment
 *     at column x(e) = alpha(left(e)) computed via longest-path topological numbering
 *     of the dual st-DAG G*.
 *   - ASCII Horvert renderer matching Hermann-SW/programming_in_propositional_logic.
 */

(function (global) {
  'use strict';

  const { extractFaces } = global.MPG;

  /**
   * Computes an st-numbering of a biconnected graph G with respect to an edge {s, t}
   * in O(|V| + |E|) time using Tarjan's two-pass st-DFS algorithm:
   *
   *   Pass 1 (DFS): Start at s, force the first tree edge to be (s -> t), and
   *     compute dfsNum[v], parent[v], preorder[], and lowVertex[v] (the vertex
   *     of minimum dfsNum reachable from v's subtree via at most one back-edge).
   *   Pass 2 (List insertion): Initialize doubly linked list L = [s, t] with
   *     sign[s] = -1. Visit vertices v in DFS preorder (skipping s and t):
   *       - If sign[lowVertex[v]] == -1: insert v BEFORE parent[v] in L, set sign[parent[v]] = +1.
   *       - Else:                        insert v AFTER  parent[v] in L, set sign[parent[v]] = -1.
   *
   * Guarantees:
   *   - stNum[s] == 1, stNum[t] == n.
   *   - Every vertex v not in {s, t} has at least one neighbor u with stNum[u] < stNum[v]
   *     and at least one neighbor w with stNum[w] > stNum[v].
   *
   * @param {PlanarGraph} G
   * @param {number} s - Source vertex (will get stNum = 1).
   * @param {number} t - Sink vertex (will get stNum = n); must be adjacent to s.
   * @returns {{ stNum: Map<number, number>, order: number[], dfsNum: Map<number, number>, lowVertex: Map<number, number> }}
   */
  function computeStNumbering(G, s, t) {
    const maxV = G.maxVertices;
    const dfsNum = new Int32Array(maxV + 1);
    const low = new Int32Array(maxV + 1);
    const lowVertex = new Int32Array(maxV + 1);
    const parent = new Int32Array(maxV + 1);
    const preorder = [];

    let timer = 0;

    // Pass 1: iterative DFS starting at s with forced first tree edge s -> t
    // (iterative avoids JS call-stack limits on large random graphs).
    dfsNum[s] = ++timer;
    low[s] = dfsNum[s];
    lowVertex[s] = s;
    preorder.push(s);

    dfsNum[t] = ++timer;
    low[t] = dfsNum[t];
    lowVertex[t] = t;
    parent[t] = s;
    preorder.push(t);

    // Build neighbor arrays for DFS traversal starting from t
    const stack = [{ v: t, nbrs: G.getAdjacentNodes(t), idx: 0 }];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const u = frame.v;

      if (frame.idx < frame.nbrs.length) {
        const w = frame.nbrs[frame.idx++];
        if (dfsNum[w] === 0) {
          parent[w] = u;
          dfsNum[w] = ++timer;
          low[w] = dfsNum[w];
          lowVertex[w] = w;
          preorder.push(w);
          stack.push({ v: w, nbrs: G.getAdjacentNodes(w), idx: 0 });
        } else if (w !== parent[u] && dfsNum[w] < dfsNum[u]) {
          // Back-edge u -> w
          if (dfsNum[w] < low[u]) {
            low[u] = dfsNum[w];
            lowVertex[u] = w;
          }
        }
      } else {
        // Post-order: propagate lowpoint up to parent[u]
        stack.pop();
        const p = parent[u];
        if (p !== 0 && p !== s && low[u] < low[p]) {
          low[p] = low[u];
          lowVertex[p] = lowVertex[u];
        }
      }
    }

    // Pass 2: Build st-ordering in a doubly linked list L = [s, t]
    const prev = new Int32Array(maxV + 1);
    const next = new Int32Array(maxV + 1);
    const sign = new Int8Array(maxV + 1);

    let head = s;
    next[s] = t;
    prev[t] = s;
    sign[s] = -1;

    const insertBefore = (node, target) => {
      const p = prev[target];
      prev[node] = p;
      next[node] = target;
      prev[target] = node;
      if (p !== 0) next[p] = node;
      else head = node;
    };

    const insertAfter = (node, target) => {
      const n = next[target];
      next[node] = n;
      prev[node] = target;
      next[target] = node;
      if (n !== 0) prev[n] = node;
    };

    for (let i = 2; i < preorder.length; i++) {
      const v = preorder[i];
      const p = parent[v];
      const lw = lowVertex[v];
      if (sign[lw] === -1) {
        insertBefore(v, p);
        sign[p] = 1;
      } else {
        insertAfter(v, p);
        sign[p] = -1;
      }
    }

    // Read st-order from head to tail
    const order = [];
    const stNum = new Map();
    const dfsMap = new Map();
    const lowMap = new Map();

    let cur = head;
    let rank = 1;
    while (cur !== 0) {
      order.push(cur);
      stNum.set(cur, rank++);
      dfsMap.set(cur, dfsNum[cur]);
      lowMap.set(cur, lowVertex[cur]);
      cur = next[cur];
    }

    return { stNum, order, dfsNum: dfsMap, lowVertex: lowMap };
  }

  /**
   * Computes the Horvert (visibility) representation of an embedded maximal
   * planar graph G using st-DFS + dual st-DAG longest-path x-coordinates
   * (Rosenstiehl & Tarjan 1986).
   *
   * Convention matching Hermann-SW/programming_in_propositional_logic:
   *   - Each vertex v is a horizontal segment at level y = stNum(v) in {1..n},
   *     spanning columns [xMin(v), xMax(v)].
   *   - Each edge e = (u -> v) (oriented stNum(u) < stNum(v)) is a vertical
   *     segment at column x(e) = alpha(left(e)) in {1..W} (W <= 2n - 4).
   *   - Outer edge (s -> t) runs vertically at column 1 from L1 (s) to Ln (t).
   *
   * @param {PlanarGraph} G - Graph with valid CCW combinatorial embedding in INC[].
   * @param {number[]} outerFace - Outer face triple [o1, o2, o3] from PHASE_II.
   * @returns {{
   *   s: number,
   *   t: number,
   *   width: number,
   *   height: number,
   *   stNum: Map<number, number>,
   *   stOrder: number[],
   *   vertexBars: Map<number, { y: number, xMin: number, xMax: number }>,
   *   edgeCols: Map<number, { id: number, u: number, v: number, x: number, yLow: number, yHigh: number }>,
   *   ascii: string
   * }}
   */
  function computeHorvertEmbedding(G, outerFace) {
    const { faces, halfEdgeFace } = extractFaces(G);

    // Identify the outer face and orient outer edge (s -> t) so that the outer
    // face lies immediately to the LEFT of (s -> t). That places edge (s -> t)
    // in column 1 on the far left of the horvert diagram.
    let s = outerFace[1];
    let t = outerFace[0];
    const outerFaceSet = new Set(outerFace);

    // Verify which direction of {o1, o2} has the outer face on its LEFT.
    // The outer face in PHASE_II is the 3-cycle whose vertices are {o1, o2, o3}
    // traversed clockwise, i.e., leftFace(o2 -> o1) has vertices {o1, o2, o3}.
    const fCandidate = halfEdgeFace.get(`${s}->${t}`);
    const fReverse = halfEdgeFace.get(`${t}->${s}`);
    let outerFaceId = fCandidate;
    if (
      fCandidate === undefined ||
      !faces[fCandidate].every((v) => outerFaceSet.has(v))
    ) {
      if (
        fReverse !== undefined &&
        faces[fReverse].every((v) => outerFaceSet.has(v))
      ) {
        [s, t] = [t, s];
        outerFaceId = fReverse;
      } else {
        // Fallback: find any face matching outerFaceSet and use its first half-edge
        for (let fi = 0; fi < faces.length; fi++) {
          if (faces[fi].length === 3 && faces[fi].every((v) => outerFaceSet.has(v))) {
            outerFaceId = fi;
            s = faces[fi][0];
            t = faces[fi][1];
            break;
          }
        }
      }
    }

    // Step 1: Compute linear-time st-numbering via st-DFS
    const { stNum, order: stOrder } = computeStNumbering(G, s, t);

    // Step 2: Split the outer face into s* (left of s->t) and t* (right of outer boundary)
    const numFaces = faces.length;
    const sStar = numFaces; // source dual vertex
    const tStar = numFaces + 1; // sink dual vertex
    const dualCount = numFaces + 2;

    const dualAdj = Array.from({ length: dualCount }, () => []);
    const dualInDeg = new Int32Array(dualCount);

    // Orient every edge upward: low -> high (stNum[low] < stNum[high])
    const orientedEdges = [];
    G.forEachEdge((e) => {
      const a = G.source[e];
      const b = G.target[e];
      const lowEnd = stNum.get(a) < stNum.get(b) ? a : b;
      const highEnd = lowEnd === a ? b : a;

      let leftF = halfEdgeFace.get(`${lowEnd}->${highEnd}`);
      let rightF = halfEdgeFace.get(`${highEnd}->${lowEnd}`);

      if (lowEnd === s && highEnd === t) {
        // Special outer edge (s -> t): left face is s*
        leftF = sStar;
      } else {
        // All other outer boundary edges have the outer face on their right -> t*
        if (rightF === outerFaceId) rightF = tStar;
        if (leftF === outerFaceId) leftF = sStar;
      }

      dualAdj[leftF].push(rightF);
      dualInDeg[rightF]++;

      orientedEdges.push({
        id: e,
        u: lowEnd,
        v: highEnd,
        leftF,
        rightF,
      });
    });

    // Step 3: Longest-path topological numbering alpha(f) on the dual DAG G*
    // alpha(s*) = 1; alpha(g) = max_{f -> g} (alpha(f) + 1)
    const alpha = new Int32Array(dualCount);
    const queue = [];
    for (let f = 0; f < dualCount; f++) {
      if (f === outerFaceId) continue; // outerFaceId was split into sStar and tStar
      if (dualInDeg[f] === 0) {
        queue.push(f);
        alpha[f] = 1;
      }
    }

    let qHead = 0;
    while (qHead < queue.length) {
      const f = queue[qHead++];
      const nextVal = alpha[f] + 1;
      const nbrs = dualAdj[f];
      for (let i = 0; i < nbrs.length; i++) {
        const g = nbrs[i];
        if (nextVal > alpha[g]) alpha[g] = nextVal;
        dualInDeg[g]--;
        if (dualInDeg[g] === 0) {
          queue.push(g);
        }
      }
    }

    // Step 4: Assign edge columns x(e) = alpha(left(e)) and vertex bar spans
    const edgeCols = new Map();
    const xMinMap = new Map();
    const xMaxMap = new Map();

    G.forEachVertex((v) => {
      xMinMap.set(v, Infinity);
      xMaxMap.set(v, -Infinity);
    });

    let maxCol = 1;
    for (const oe of orientedEdges) {
      const x = alpha[oe.leftF];
      if (x > maxCol) maxCol = x;

      edgeCols.set(oe.id, {
        id: oe.id,
        u: oe.u,
        v: oe.v,
        x,
        yLow: stNum.get(oe.u),
        yHigh: stNum.get(oe.v),
      });

      if (x < xMinMap.get(oe.u)) xMinMap.set(oe.u, x);
      if (x > xMaxMap.get(oe.u)) xMaxMap.set(oe.u, x);
      if (x < xMinMap.get(oe.v)) xMinMap.set(oe.v, x);
      if (x > xMaxMap.get(oe.v)) xMaxMap.set(oe.v, x);
    }

    const vertexBars = new Map();
    G.forEachVertex((v) => {
      vertexBars.set(v, {
        y: stNum.get(v),
        xMin: xMinMap.get(v),
        xMax: xMaxMap.get(v),
      });
    });

    const width = maxCol;
    const height = G.numVertices;
    const ascii = renderHorvertAscii(stOrder, vertexBars, edgeCols, width);

    return {
      s,
      t,
      width,
      height,
      stNum,
      stOrder,
      vertexBars,
      edgeCols,
      ascii,
    };
  }

  /**
   * Renders the Horvert planar representation as Unicode box-drawing ASCII art
   * in the exact style of Hermann-SW/programming_in_propositional_logic (--horvert):
   *
   *            1  2  3  4  5  6
   *   L5 ( 5): ┬━━┬━━━━━┬━━┬━━━
   *            │  │     │  │
   *   ...
   *   L1 ( 2): ┴━━┴━━┴━━━━━━━━┴
   */
  function renderHorvertAscii(stOrder, vertexBars, edgeCols, width) {
    const n = stOrder.length;
    const colWidth = width >= 100 ? 4 : 3;
    const lvlWidth = String(n).length;
    const vWidth = Math.max(2, String(Math.max(...stOrder)).length);

    // Precompute, for each (row y, col x), whether an edge goes UP from y and/or DOWN from y
    const hasUp = new Set();
    const hasDown = new Set();
    const passesBetween = new Set(); // key "y_col" means an edge crosses strictly between y and y+1

    for (const ec of edgeCols.values()) {
      hasUp.add(`${ec.yLow}_${ec.x}`);
      hasDown.add(`${ec.yHigh}_${ec.x}`);
      for (let y = ec.yLow; y < ec.yHigh; y++) {
        passesBetween.add(`${y}_${ec.x}`);
      }
      for (let y = ec.yLow + 1; y < ec.yHigh; y++) {
        hasUp.add(`${y}_${ec.x}`);
        hasDown.add(`${y}_${ec.x}`);
      }
    }

    const prefixLen = 1 + lvlWidth + 2 + vWidth + 3; // "L<lvl> (<v>): "
    const indent = ' '.repeat(prefixLen);

    // Header row with column numbers 1..width
    let header = indent;
    for (let c = 1; c <= width; c++) {
      header += String(c).padEnd(colWidth, ' ');
    }
    const lines = [header.trimEnd()];

    for (let y = n; y >= 1; y--) {
      const v = stOrder[y - 1];
      const bar = vertexBars.get(v);
      const label = `L${String(y).padStart(lvlWidth, ' ')} (${String(v).padStart(vWidth, ' ')}): `;

      let rowStr = label;
      for (let c = 1; c <= width; c++) {
        const onBar = c >= bar.xMin && c <= bar.xMax;
        const barRight = c >= bar.xMin && c < bar.xMax;
        const up = hasUp.has(`${y}_${c}`);
        const down = hasDown.has(`${y}_${c}`);

        let ch;
        if (onBar) {
          if (up && down) ch = '┼';
          else if (up) ch = '┴';
          else if (down) ch = '┬';
          else ch = '━';
        } else if (up && down) {
          ch = '│';
        } else {
          ch = ' ';
        }

        const fill = barRight ? '━'.repeat(colWidth - 1) : ' '.repeat(colWidth - 1);
        rowStr += ch + fill;
      }
      lines.push(rowStr.trimEnd());

      // Spacer row with vertical edge segments between row y and row y-1
      if (y > 1) {
        let gapStr = indent;
        for (let c = 1; c <= width; c++) {
          const ch = passesBetween.has(`${y - 1}_${c}`) ? '│' : ' ';
          gapStr += ch + ' '.repeat(colWidth - 1);
        }
        lines.push(gapStr.trimEnd());
      }
    }

    return lines.join('\n');
  }

  /**
   * Verifies all geometric invariants of a Horvert visibility representation:
   *   1. Valid st-numbering (s=1, t=n, every internal vertex has smaller & larger neighbor).
   *   2. Every edge attaches strictly inside both endpoint bars.
   *   3. No two edges overlap vertically on the same column.
   *   4. No vertical edge passes through a non-endpoint vertex's horizontal bar.
   */
  function verifyHorvert(G, horvert) {
    const errors = [];
    const { s, t, stNum, vertexBars, edgeCols } = horvert;
    const n = G.numVertices;

    if (stNum.get(s) !== 1 || stNum.get(t) !== n) {
      errors.push(`st-numbering endpoints invalid: st(s)=${stNum.get(s)}, st(t)=${stNum.get(t)}`);
    }

    G.forEachVertex((v) => {
      if (v === s || v === t) return;
      const sv = stNum.get(v);
      let hasLow = false;
      let hasHigh = false;
      G.forEachIncidentEdge(v, (e) => {
        const sw = stNum.get(G.opposite(v, e));
        if (sw < sv) hasLow = true;
        if (sw > sv) hasHigh = true;
      });
      if (!hasLow || !hasHigh) {
        errors.push(`Vertex ${v} (st=${sv}) violates st-numbering property.`);
      }
    });

    const cols = [...edgeCols.values()];
    for (const ec of cols) {
      const bu = vertexBars.get(ec.u);
      const bv = vertexBars.get(ec.v);
      if (ec.x < bu.xMin || ec.x > bu.xMax) {
        errors.push(`Edge ${ec.id} col ${ec.x} outside bar of ${ec.u} [${bu.xMin}, ${bu.xMax}]`);
      }
      if (ec.x < bv.xMin || ec.x > bv.xMax) {
        errors.push(`Edge ${ec.id} col ${ec.x} outside bar of ${ec.v} [${bv.xMin}, ${bv.xMax}]`);
      }
    }

    // Check no two edges overlap on the same column
    for (let i = 0; i < cols.length; i++) {
      for (let j = i + 1; j < cols.length; j++) {
        const a = cols[i];
        const b = cols[j];
        if (a.x === b.x) {
          if (Math.max(a.yLow, b.yLow) < Math.min(a.yHigh, b.yHigh)) {
            errors.push(`Edges ${a.id} and ${b.id} overlap on column ${a.x}`);
          }
        }
      }
    }

    // Check no vertical edge pierces a non-endpoint vertex bar
    for (const ec of cols) {
      for (const [v, bar] of vertexBars.entries()) {
        if (v === ec.u || v === ec.v) continue;
        if (bar.y > ec.yLow && bar.y < ec.yHigh && ec.x >= bar.xMin && ec.x <= bar.xMax) {
          errors.push(`Edge ${ec.id} (col ${ec.x}) pierces vertex ${v} bar [${bar.xMin}, ${bar.xMax}] at y=${bar.y}`);
        }
      }
    }

    return { ok: errors.length === 0, errors };
  }

  global.MPG = global.MPG || {};
  global.MPG.computeStNumbering = computeStNumbering;
  global.MPG.computeHorvertEmbedding = computeHorvertEmbedding;
  global.MPG.renderHorvertAscii = renderHorvertAscii;
  global.MPG.verifyHorvert = verifyHorvert;
})(typeof window !== 'undefined' ? window : globalThis);
