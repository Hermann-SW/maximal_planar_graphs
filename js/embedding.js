/**
 * @file js/embedding.js
 * @description Chapters 4, 5, and 6 from IAI-TR-93-10:
 *   "A simple linear time algorithm for embedding maximal planar graphs"
 *   (Hermann Stamm-Wilbrandt, Universität Bonn, 1993).
 *
 * Implements:
 *   - Chapter 4: Reduction and inverse reduction of degree-3, 4, and 5 vertices
 *     in O(1) time (Definition 1, Lemmas 4.1–4.4, Definition 5).
 *   - Chapter 5: Linear-time combinatorial maximal planar embedding in 3 phases:
 *       PHASE_I   — reduce G to K4 by repeatedly reducing reducible vertices,
 *                   maintaining the REDUCIBLE vertex_set locally in O(1) per step.
 *       PHASE_II  — embed the remaining K4 with counter-clockwise INC lists.
 *       PHASE_III — undo all reductions in reverse order using a 5-bounded
 *                   compaction COMPACT, producing a valid CCW planar embedding.
 *   - Chapter 6: Linear-time maximal planarity testing via Tests 1a, 1b
 *     (SIMPLE_GRAPH with two-pass bucket sort), 2a, 2b, 2c, 3a, 4a, and 5a.
 *
 * Also supports an optional protected outer-face triple {o1, o2, o3} and a
 * per-step inverse-reduction hook so Chapter 7 (Straight-Line Drawing) builds
 * directly on the exact same PHASE_I / PHASE_II / PHASE_III pipeline.
 */

(function (global) {
  'use strict';

  const { VertexSet, Compaction } = global.MPG;

  /** Definition 1 threshold: v is small iff degree(v) < 18. */
  const SMALL_THRESHOLD = 18;

  /**
   * Tests whether vertex v is small (Definition 1: degree(v) < 18).
   */
  function isSmall(G, v) {
    return G.deg[v] < SMALL_THRESHOLD;
  }

  /**
   * Tests whether vertex v is reducible (Definition 1, with Lemma 7.1 extension
   * allowing up to 3 outer-face vertices to be marked non-reducible).
   *
   * A vertex v is reducible iff it is not protected and:
   *   - degree(v) <= 3, OR
   *   - degree(v) == 4 and v has at least 2 small neighbors, OR
   *   - degree(v) == 5 and v has at least 4 small neighbors.
   */
  function isReducible(G, v, protectedSet = null) {
    if (!G.vInGraph[v]) return false;
    if (protectedSet && protectedSet[v]) return false;
    const d = G.deg[v];
    if (d <= 3) return true;
    if (d === 4) {
      let smallCount = 0;
      G.forEachIncidentEdge(v, (e) => {
        if (isSmall(G, G.opposite(v, e))) smallCount++;
      });
      return smallCount >= 2;
    }
    if (d === 5) {
      let smallCount = 0;
      G.forEachIncidentEdge(v, (e) => {
        if (isSmall(G, G.opposite(v, e))) smallCount++;
      });
      return smallCount >= 4;
    }
    return false;
  }

  /**
   * Chapter 6, Test 1b: SIMPLE_GRAPH(G)
   * Verifies in O(|V| + |E|) time that G contains no self-loops and no parallel
   * edges using two passes of stable bucket sort on (min(u, v), max(u, v)).
   *
   * @param {PlanarGraph} G
   * @returns {{ ok: boolean, reason?: string }}
   */
  function checkSimpleGraph(G) {
    const n = G.numVertices;
    const m = G.numEdges;

    // Map active vertex IDs to compact indices 1..n (array A in paper)
    const A = new Int32Array(G.maxVertices + 1);
    let idx = 0;
    G.forEachVertex((v) => {
      A[v] = ++idx;
    });

    // Check for self-loops and collect edge records
    const edgeList = new Array(m);
    let ei = 0;
    let selfLoopEdge = 0;
    G.forEachEdge((e) => {
      if (G.source[e] === G.target[e]) {
        selfLoopEdge = e;
      }
      const au = A[G.source[e]];
      const av = A[G.target[e]];
      edgeList[ei++] = {
        e,
        lo: au < av ? au : av,
        hi: au < av ? av : au,
      };
    });

    if (selfLoopEdge !== 0) {
      return {
        ok: false,
        test: '1b',
        reason: `Test 1b (SIMPLE_GRAPH): self-loop present at vertex ${G.source[selfLoopEdge]}.`,
      };
    }

    if (m <= 1) return { ok: true };

    // Stable bucket sort pass 1: sort by lo = MIN(A[source], A[target]) in 1..n
    const buckets1 = Array.from({ length: n + 1 }, () => []);
    for (let i = 0; i < m; i++) {
      buckets1[edgeList[i].lo].push(edgeList[i]);
    }
    const pass1 = [];
    for (let b = 1; b <= n; b++) {
      const bucket = buckets1[b];
      for (let j = 0; j < bucket.length; j++) pass1.push(bucket[j]);
    }

    // Stable bucket sort pass 2: sort by hi = MAX(A[source], A[target]) in 1..n
    const buckets2 = Array.from({ length: n + 1 }, () => []);
    for (let i = 0; i < m; i++) {
      buckets2[pass1[i].hi].push(pass1[i]);
    }
    const sorted = [];
    for (let b = 1; b <= n; b++) {
      const bucket = buckets2[b];
      for (let j = 0; j < bucket.length; j++) sorted.push(bucket[j]);
    }

    // Parallel edges are now consecutive in sorted[]
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].lo === sorted[i - 1].lo && sorted[i].hi === sorted[i - 1].hi) {
        const dup = sorted[i].e;
        return {
          ok: false,
          test: '1b',
          reason: `Test 1b (SIMPLE_GRAPH): parallel edges found between vertices ${G.source[dup]} and ${G.target[dup]}.`,
        };
      }
    }

    return { ok: true };
  }

  /**
   * Constant-time routine from Lemma 4.2 to find a vertex w in H = N(v)
   * having exactly 2 neighbors inside H (for k = degree(v) in {4, 5}), along
   * with the non-neighbor(s) in H - ({w} U N(w)).
   *
   * Runs in O(4 + 3*18) = O(1) for k = 4 and O(5 + 4*18) = O(1) for k = 5
   * because it only scans incidence lists of small vertices (degree < 18).
   *
   * @param {PlanarGraph} G - Graph after removing v and its incident edges.
   * @param {number[]} H - The k distinct neighbors of v.
   * @param {Int32Array} mark - Reusable stamp array for O(1) membership in H.
   * @param {number} stamp - Current unique stamp value.
   * @returns {{ ok: boolean, w?: number, nonNeighbors?: number[] }}
   */
  function findReductionAnchorW(G, H, mark, stamp) {
    const k = H.length;
    for (let i = 0; i < k; i++) {
      mark[H[i]] = stamp;
    }

    const smallInH = [];
    const largeInH = [];
    for (let i = 0; i < k; i++) {
      if (isSmall(G, H[i])) smallInH.push(H[i]);
      else largeInH.push(H[i]);
    }

    // Track neighbor count in H for each small vertex u in H
    let smallWithAllThree = 0;
    for (let i = 0; i < smallInH.length; i++) {
      const u = smallInH[i];
      // Collect distinct neighbors of u inside H (O(1) since deg(u) < 18)
      const nbrsInH = [];
      G.forEachIncidentEdge(u, (e) => {
        const y = G.opposite(u, e);
        if (mark[y] === stamp && !nbrsInH.includes(y)) {
          nbrsInH.push(y);
        }
      });

      if (nbrsInH.length === 2) {
        const nonNeighbors = [];
        for (let j = 0; j < k; j++) {
          const x = H[j];
          if (x !== u && !nbrsInH.includes(x)) {
            nonNeighbors.push(x);
          }
        }
        if (nonNeighbors.length === k - 3) {
          return { ok: true, w: u, nonNeighbors };
        }
      } else if (k === 4 && nbrsInH.length === 3) {
        smallWithAllThree++;
      }
    }

    // Lemma 4.2 special case for k = 4:
    // If the 2 small neighbors in H are each adjacent to all 3 other vertices
    // in H, then by planarity the 2 large vertices in H cannot be adjacent
    // (otherwise {v} U H induces K5). Pick one large vertex as w and the other
    // as x (if they were adjacent in a non-planar graph, the created parallel
    // edge is caught later by Test 2b or Test 3a).
    if (k === 4 && smallInH.length === 2 && smallWithAllThree === 2 && largeInH.length === 2) {
      return { ok: true, w: largeInH[0], nonNeighbors: [largeInH[1]] };
    }

    return { ok: false };
  }

  /**
   * Lemma 5.1: Update(x, REDUCIBLE)
   */
  function updateVertexReducible(G, x, REDUCIBLE, protectedSet) {
    if (isReducible(G, x, protectedSet)) {
      REDUCIBLE.insert(x);
    } else {
      REDUCIBLE.remove(x);
    }
  }

  /**
   * Lemma 5.1: Update_local(H, REDUCIBLE)
   * Updates REDUCIBLE in O(1) time after reducing vertex v with neighborhood H.
   */
  function updateLocalReducible(G, H, wasSmall, REDUCIBLE, protectedSet) {
    for (let i = 0; i < H.length; i++) {
      const x = H[i];
      if (!G.vInGraph[x]) continue;
      if (isSmall(G, x) || wasSmall[i]) {
        updateVertexReducible(G, x, REDUCIBLE, protectedSet);
        G.forEachIncidentEdge(x, (e) => {
          const y = G.opposite(x, e);
          if (G.deg[y] <= 5) {
            updateVertexReducible(G, y, REDUCIBLE, protectedSet);
          }
        });
      }
    }
  }

  /**
   * Chapter 5 & Chapter 6: Maximal_planar_embedding(G) with full maximal
   * planarity testing (Tests 1a, 1b, 2a, 2b, 2c, 3a, 4a, 5a).
   *
   * Modifies G in place so that upon success its incidence lists INC[v] form a
   * counter-clockwise combinatorial planar embedding of G.
   *
   * @param {PlanarGraph} G
   * @param {object} [options]
   * @param {number[]|null} [options.outerFace] - Optional [o1, o2, o3] kept unreduced (Lemma 7.1).
   * @param {function} [options.onPhaseIIComplete] - Hook called after K4 is embedded: (G, k4Vertices).
   * @param {function} [options.onInverseReduction] - Hook called on each PHASE_III step:
   *   ({ k, u, cycle, removedEdges }) where cycle = [x0, ..., x_{k-1}] in CCW face order.
   * @returns {{
   *   isMaximalPlanar: boolean,
   *   failedTest?: string,
   *   reason?: string,
   *   outerFace?: number[],
   *   reductionLog: Array<{ v: number, k: number }>
   * }}
   */
  function embedMaximalPlanar(G, options = {}) {
    const outerFace = options.outerFace || null;
    const onPhaseIIComplete = options.onPhaseIIComplete || null;
    const onInverseReduction = options.onInverseReduction || null;
    const reductionLog = [];

    // -------------------------------------------------------------------------
    // Chapter 6, Test 1a: |V| >= 4 and |E| == 3|V| - 6 (Lemma 2.3)
    // -------------------------------------------------------------------------
    if (G.numVertices < 4) {
      return {
        isMaximalPlanar: false,
        failedTest: '1a',
        reason: `Test 1a: graph has ${G.numVertices} vertices (K4 with 4 vertices is the smallest maximal planar graph).`,
        reductionLog,
      };
    }
    if (G.numEdges !== 3 * G.numVertices - 6) {
      return {
        isMaximalPlanar: false,
        failedTest: '1a',
        reason: `Test 1a: |E| = ${G.numEdges} != 3|V| - 6 = ${3 * G.numVertices - 6}.`,
        reductionLog,
      };
    }

    // -------------------------------------------------------------------------
    // Chapter 6, Test 1b: SIMPLE_GRAPH (no self-loops or parallel edges)
    // -------------------------------------------------------------------------
    const simpleCheck = checkSimpleGraph(G);
    if (!simpleCheck.ok) {
      return {
        isMaximalPlanar: false,
        failedTest: simpleCheck.test,
        reason: simpleCheck.reason,
        reductionLog,
      };
    }

    // Optional protected outer face vertices (Lemma 7.1)
    let protectedSet = null;
    if (outerFace && outerFace.length === 3) {
      protectedSet = new Uint8Array(G.maxVertices + 1);
      protectedSet[outerFace[0]] = 1;
      protectedSet[outerFace[1]] = 1;
      protectedSet[outerFace[2]] = 1;
    }

    // -------------------------------------------------------------------------
    // PHASE_I: Repeatedly reduce reducible vertices until |V| == 4
    // -------------------------------------------------------------------------
    const REDUCIBLE = new VertexSet(G.maxVertices);
    G.forEachVertex((v) => {
      if (isReducible(G, v, protectedSet)) {
        REDUCIBLE.insert(v);
      }
    });

    // Stack S storing reduction records (mirrors the flat stack in Chapter 5)
    const S = [];
    const mark = new Int32Array(G.maxVertices + 1);
    let stamp = 0;

    while (G.numVertices > 4) {
      // Chapter 6, Test 2a: there must be a reducible vertex left (Lemma 2.6)
      if (REDUCIBLE.empty()) {
        return {
          isMaximalPlanar: false,
          failedTest: '2a',
          reason: `Test 2a: no reducible vertex left while |V| = ${G.numVertices} > 4.`,
          reductionLog,
        };
      }

      const v = REDUCIBLE.choose();
      REDUCIBLE.remove(v);
      const k = G.deg[v];

      // Maximal planar graphs are triconnected (Lemma 2.1): degree(v) >= 3
      if (k < 3) {
        return {
          isMaximalPlanar: false,
          failedTest: '2a',
          reason: `Test 2a: vertex ${v} has degree ${k} < 3 (maximal planar graphs are triconnected).`,
          reductionLog,
        };
      }

      // Collect incident edges and neighbors H = N(v), checking Test 2b
      const incEdges = G.getIncidentEdges(v);
      const H = [];
      const wasSmall = [];
      stamp++;
      for (let i = 0; i < incEdges.length; i++) {
        const u = G.opposite(v, incEdges[i]);
        // Chapter 6, Test 2b: parallel edges in INC[v]
        if (mark[u] === stamp) {
          return {
            isMaximalPlanar: false,
            failedTest: '2b',
            reason: `Test 2b: parallel edges detected in INC[${v}] to vertex ${u}.`,
            reductionLog,
          };
        }
        mark[u] = stamp;
        H.push(u);
        wasSmall.push(isSmall(G, u));
      }

      // Remove all edges incident to v and push them on S
      for (let i = 0; i < incEdges.length; i++) {
        G.removeEdge(incEdges[i]);
        S.push(incEdges[i]);
      }
      // Remove v and push it on S
      G.removeVertex(v);
      S.push(v);

      // If k in {4, 5}, find anchor w in H with exactly 2 neighbors in H (Lemma 4.2)
      if (k >= 4) {
        stamp++;
        const anchor = findReductionAnchorW(G, H, mark, stamp);
        // Chapter 6, Test 2c: no vertex w with exactly 2 neighbors in N(v)
        if (!anchor.ok) {
          return {
            isMaximalPlanar: false,
            failedTest: '2c',
            reason: `Test 2c: no neighbor w in N(${v}) has exactly 2 neighbors in N(${v}) (k = ${k}).`,
            reductionLog,
          };
        }
        const w = anchor.w;
        if (k === 4) {
          const e1 = G.newEdge(w, anchor.nonNeighbors[0]);
          S.push(e1);
        } else {
          // k === 5
          const e1 = G.newEdge(w, anchor.nonNeighbors[0]);
          const e2 = G.newEdge(w, anchor.nonNeighbors[1]);
          S.push(e1);
          S.push(e2);
        }
      }

      // Update REDUCIBLE locally in O(1) time (Lemma 5.1)
      updateLocalReducible(G, H, wasSmall, REDUCIBLE, protectedSet);

      // Push k on S
      S.push(k);
      reductionLog.push({ v, k });
    }

    // -------------------------------------------------------------------------
    // Chapter 6, Test 3a: after PHASE_I, remaining 4-vertex, 6-edge graph must
    // be simple (i.e. K4, no parallel edges created during degree-4 reductions)
    // -------------------------------------------------------------------------
    const k4Verts = G.getVertices();
    const k4Edges = G.getEdges();
    if (k4Verts.length !== 4 || k4Edges.length !== 6) {
      return {
        isMaximalPlanar: false,
        failedTest: '3a',
        reason: `Test 3a: reduced graph is not K4 (|V|=${k4Verts.length}, |E|=${k4Edges.length}).`,
        reductionLog,
      };
    }
    for (let i = 0; i < k4Edges.length; i++) {
      const a = k4Edges[i];
      if (a.u === a.v) {
        return {
          isMaximalPlanar: false,
          failedTest: '3a',
          reason: `Test 3a: self-loop on reduced K4 at vertex ${a.u}.`,
          reductionLog,
        };
      }
      for (let j = i + 1; j < k4Edges.length; j++) {
        const b = k4Edges[j];
        if ((a.u === b.u && a.v === b.v) || (a.u === b.v && a.v === b.u)) {
          return {
            isMaximalPlanar: false,
            failedTest: '3a',
            reason: `Test 3a: parallel edges between ${a.u} and ${a.v} in reduced 4-vertex graph.`,
            reductionLog,
          };
        }
      }
    }

    // -------------------------------------------------------------------------
    // PHASE_II: Embed the remaining K4 with counter-clockwise incidence lists.
    // If an outerFace [o1, o2, o3] was fixed (Lemma 7.1), place those 3 on the
    // outer face and the remaining vertex inside; otherwise pick any 3 as outer.
    // -------------------------------------------------------------------------
    let o1, o2, o3, v4;
    if (outerFace && outerFace.length === 3) {
      [o1, o2, o3] = outerFace;
      v4 = k4Verts.find((x) => x !== o1 && x !== o2 && x !== o3);
    } else {
      [o1, o2, o3, v4] = k4Verts;
    }

    const findK4Edge = (a, b) => {
      for (let i = 0; i < k4Edges.length; i++) {
        const ed = k4Edges[i];
        if ((ed.u === a && ed.v === b) || (ed.u === b && ed.v === a)) return ed.id;
      }
      return 0;
    };

    const e12 = findK4Edge(o1, o2);
    const e23 = findK4Edge(o2, o3);
    const e31 = findK4Edge(o3, o1);
    const e14 = findK4Edge(o1, v4);
    const e24 = findK4Edge(o2, v4);
    const e34 = findK4Edge(o3, v4);

    // CCW embedding with outer triangle (o1, o2, o3) and inner vertex v4:
    //   o1 (bottom-left):  [e12, e14, e31]
    //   o2 (bottom-right): [e23, e24, e12]
    //   o3 (top):          [e31, e34, e23]
    //   v4 (center):       [e14, e24, e34]
    G.setIncidenceOrder(o1, [e12, e14, e31]);
    G.setIncidenceOrder(o2, [e23, e24, e12]);
    G.setIncidenceOrder(o3, [e31, e34, e23]);
    G.setIncidenceOrder(v4, [e14, e24, e34]);

    if (onPhaseIIComplete) {
      onPhaseIIComplete(G, { o1, o2, o3, v4 });
    }

    // -------------------------------------------------------------------------
    // PHASE_III: Undo all reductions in reverse order using 5-bounded COMPACT
    // -------------------------------------------------------------------------
    const COMPACT = new Compaction(G);
    G.forEachEdge((e) => {
      COMPACT.add(G.source[e], e);
    });

    while (S.length > 0) {
      const k = S.pop();
      let u;
      let oldEdges;
      let cycle; // [x0, x1, ..., x_{k-1}]
      let boundaryAfter; // boundaryAfter[i] = edge {x_{(i-1) mod k}, x_i} in INC[x_i]
      let removedEdges = [];

      if (k === 3) {
        u = S.pop();
        const h3 = S.pop();
        const h2 = S.pop();
        const h1 = S.pop();
        oldEdges = [h1, h2, h3];

        const x0 = G.opposite(u, h1);
        const y = G.opposite(u, h2);
        const z = G.opposite(u, h3);

        // Find edges {x0, y}, {y, z}, {z, x0} in O(1) via COMPACT (Corollary 3.3)
        const e_x0y = COMPACT.findEdge(x0, y);
        const e_yz = COMPACT.findEdge(y, z);
        const e_zx0 = COMPACT.findEdge(z, x0);

        // Chapter 6, Test 4a: all 3 edges must exist and lie on a common face
        if (e_x0y === 0 || e_yz === 0 || e_zx0 === 0) {
          return {
            isMaximalPlanar: false,
            failedTest: '4a',
            reason: `Test 4a: neighbors {${x0}, ${y}, ${z}} of vertex ${u} do not form a triangle in G'.`,
            reductionLog,
          };
        }

        let x1, x2, b01, b12, b20;
        if (G.cyclicIncidentSucc(e_zx0, x0) === e_x0y) {
          x1 = y;
          x2 = z;
          b01 = e_x0y;
          b12 = e_yz;
          b20 = e_zx0;
        } else if (G.cyclicIncidentPred(e_zx0, x0) === e_x0y) {
          x1 = z;
          x2 = y;
          b01 = e_zx0;
          b12 = e_yz;
          b20 = e_x0y;
        } else {
          return {
            isMaximalPlanar: false,
            failedTest: '4a',
            reason: `Test 4a: triangle {${x0}, ${y}, ${z}} around vertex ${u} does not bound a common face (at vertex ${x0}).`,
            reductionLog,
          };
        }

        // Verify the other two corners of the triangular face as well (Test 4a)
        if (
          G.cyclicIncidentSucc(b01, x1) !== b12 ||
          G.cyclicIncidentSucc(b12, x2) !== b20
        ) {
          return {
            isMaximalPlanar: false,
            failedTest: '4a',
            reason: `Test 4a: triangle {${x0}, ${x1}, ${x2}} around vertex ${u} is a separating triangle, not a face.`,
            reductionLog,
          };
        }

        cycle = [x0, x1, x2];
        // For each x_i, insert {u, x_i} right after {x_{(i-1) mod 3}, x_i} in INC[x_i]
        boundaryAfter = [b20, b01, b12];
      } else if (k === 4) {
        const e1 = S.pop();
        u = S.pop();
        const h4 = S.pop();
        const h3 = S.pop();
        const h2 = S.pop();
        const h1 = S.pop();
        oldEdges = [h1, h2, h3, h4];

        const x0 = G.source[e1];
        const x2 = G.target[e1];

        // Definition 5 (k = 4):
        //   {x0, x1} = cyclic_succ({x0, x2}, x0)
        //   {x0, x3} = cyclic_pred({x0, x2}, x0)
        const b01 = G.cyclicIncidentSucc(e1, x0);
        const b30 = G.cyclicIncidentPred(e1, x0);
        const x1 = G.opposite(x0, b01);
        const x3 = G.opposite(x0, b30);

        const b12 = G.cyclicIncidentPred(e1, x2);
        const b23 = G.cyclicIncidentSucc(e1, x2);

        // Consistency check: faces on both sides of e1 must be triangles
        if (
          G.opposite(x2, b12) !== x1 ||
          G.opposite(x2, b23) !== x3 ||
          G.cyclicIncidentSucc(b01, x1) !== b12 ||
          G.cyclicIncidentSucc(b23, x3) !== b30
        ) {
          return {
            isMaximalPlanar: false,
            failedTest: '5a',
            reason: `Test 5a: diagonal {${x0}, ${x2}} does not bound two valid triangular faces for vertex ${u}.`,
            reductionLog,
          };
        }

        // Remove edge {x0, x2} from G' and COMPACT
        G.removeEdge(e1);
        COMPACT.remove(e1);
        removedEdges = [[x0, x2]];

        cycle = [x0, x1, x2, x3];
        boundaryAfter = [b30, b01, b12, b23];
      } else {
        // k === 5
        const e2 = S.pop();
        const e1 = S.pop();
        u = S.pop();
        const h5 = S.pop();
        const h4 = S.pop();
        const h3 = S.pop();
        const h2 = S.pop();
        const h1 = S.pop();
        oldEdges = [h1, h2, h3, h4, h5];

        // x0 is the common endpoint of e1 and e2
        const x0 =
          G.source[e1] === G.source[e2] || G.source[e1] === G.target[e2]
            ? G.source[e1]
            : G.target[e1];

        let e02, e03;
        if (G.cyclicIncidentSucc(e2, x0) === e1) {
          e02 = e1;
          e03 = e2;
        } else if (G.cyclicIncidentSucc(e1, x0) === e2) {
          e02 = e2;
          e03 = e1;
        } else {
          return {
            isMaximalPlanar: false,
            failedTest: '5a',
            reason: `Test 5a: added diagonals at vertex ${x0} are not cyclically adjacent for vertex ${u}.`,
            reductionLog,
          };
        }

        const x2 = G.opposite(x0, e02);
        const x3 = G.opposite(x0, e03);
        const b01 = G.cyclicIncidentSucc(e02, x0);
        const b40 = G.cyclicIncidentPred(e03, x0);
        const x1 = G.opposite(x0, b01);
        const x4 = G.opposite(x0, b40);

        const b12 = G.cyclicIncidentPred(e02, x2);
        const b23 = G.cyclicIncidentSucc(e02, x2);
        const b34 = G.cyclicIncidentSucc(e03, x3);

        // Consistency check: the 3 faces around e02 and e03 must form a 5-cycle
        if (
          G.opposite(x2, b12) !== x1 ||
          G.opposite(x2, b23) !== x3 ||
          G.cyclicIncidentPred(e03, x3) !== b23 ||
          G.opposite(x3, b34) !== x4 ||
          G.cyclicIncidentSucc(b01, x1) !== b12 ||
          G.cyclicIncidentSucc(b34, x4) !== b40
        ) {
          return {
            isMaximalPlanar: false,
            failedTest: '5a',
            reason: `Test 5a: added diagonals at vertex ${x0} do not bound a valid 5-face for vertex ${u}.`,
            reductionLog,
          };
        }

        // Remove edges {x0, x2} and {x0, x3} from G' and COMPACT
        G.removeEdge(e02);
        COMPACT.remove(e02);
        G.removeEdge(e03);
        COMPACT.remove(e03);
        removedEdges = [
          [x0, x2],
          [x0, x3],
        ];

        cycle = [x0, x1, x2, x3, x4];
        boundaryAfter = [b40, b01, b12, b23, b34];
      }

      // Chapter 6, Test 5a: match each old edge h in oldEdges to its unique x_i in cycle
      const matchedEdge = new Int32Array(k);
      for (let i = 0; i < k; i++) {
        const h = oldEdges[i];
        const opp = G.opposite(u, h);
        let foundIdx = -1;
        for (let j = 0; j < k; j++) {
          if (cycle[j] === opp) {
            foundIdx = j;
            break;
          }
        }
        if (foundIdx === -1 || matchedEdge[foundIdx] !== 0) {
          return {
            isMaximalPlanar: false,
            failedTest: '5a',
            reason: `Test 5a: old edge {${u}, ${opp}} does not match face boundary {${cycle.join(', ')}}.`,
            reductionLog,
          };
        }
        matchedEdge[foundIdx] = h;
      }

      // Definition 5: reinsert vertex u and its edges {u, x_i} for i = k-1..0
      // so INC[u] is in counter-clockwise order [{u, x_{k-1}}, ..., {u, x_0}]
      // and each {u, x_i} lies between {x_{(i-1)mod k}, x_i} and {x_i, x_{(i+1)mod k}}.
      G.reinsertVertex(u);
      for (let i = k - 1; i >= 0; i--) {
        const h = matchedEdge[i];
        const xi = cycle[i];
        const afterXi = boundaryAfter[i];
        if (G.source[h] === xi) {
          G.reinsertEdge(h, afterXi, 0);
        } else {
          G.reinsertEdge(h, 0, afterXi);
        }
        COMPACT.add(u, h);
      }

      if (onInverseReduction) {
        onInverseReduction({ k, u, cycle, removedEdges });
      }
    }

    return {
      isMaximalPlanar: true,
      outerFace: [o1, o2, o3],
      reductionLog,
    };
  }

  /**
   * Utility: extracts all faces of a combinatorial planar embedding G.
   * For each directed half-edge (u -> v), the face to its LEFT is traversed by
   * stepping across cyclicIncidentPred(e, v) around each vertex v.
   *
   * @param {PlanarGraph} G
   * @returns {{ faces: number[][], halfEdgeFace: Map<string, number> }}
   */
  function extractFaces(G) {
    const visited = new Set();
    const faces = [];
    const halfEdgeFace = new Map();

    const key = (u, v) => `${u}->${v}`;

    const edges = G.getEdges();
    const halfEdges = [];
    for (const { id, u, v } of edges) {
      halfEdges.push({ e: id, from: u, to: v });
      halfEdges.push({ e: id, from: v, to: u });
    }

    for (const start of halfEdges) {
      const sk = key(start.from, start.to);
      if (visited.has(sk)) continue;

      const faceId = faces.length;
      const verts = [];
      let curE = start.e;
      let curFrom = start.from;
      let curTo = start.to;

      let guard = 0;
      const limit = 2 * G.numEdges + 5;
      while (!visited.has(key(curFrom, curTo)) && guard++ < limit) {
        const k = key(curFrom, curTo);
        visited.add(k);
        halfEdgeFace.set(k, faceId);
        verts.push(curFrom);

        // Next half-edge along the left face: turn right (clockwise = pred in CCW INC[curTo])
        const nextE = G.cyclicIncidentPred(curE, curTo);
        const nextTo = G.opposite(curTo, nextE);
        curFrom = curTo;
        curTo = nextTo;
        curE = nextE;
      }

      faces.push(verts);
    }

    return { faces, halfEdgeFace };
  }

  global.MPG = global.MPG || {};
  global.MPG.isSmall = isSmall;
  global.MPG.isReducible = isReducible;
  global.MPG.checkSimpleGraph = checkSimpleGraph;
  global.MPG.findReductionAnchorW = findReductionAnchorW;
  global.MPG.embedMaximalPlanar = embedMaximalPlanar;
  global.MPG.extractFaces = extractFaces;
})(typeof window !== 'undefined' ? window : globalThis);
