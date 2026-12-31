/**
 * @file js/randomGraph.js
 * @description Chapter 8 from IAI-TR-93-10:
 *   "Generation of random (maximal) planar graphs" (Algorithm Random_maximal_planar_graph(n)).
 *
 * Generates a random maximal planar graph on n >= 4 vertices together with its
 * counter-clockwise combinatorial embedding in O(n) time and O(n) space:
 *
 *   1. Starts from an embedded K4 (vertices 1..4, edges 1..6) and puts all 6
 *      edges into an O(1) Urn U(5n) with active[e] = 1.
 *   2. Repeats n - 4 times:
 *        - Draws random edges from U until an active edge e is obtained, then
 *          puts e back into U (amortized O(1) time, Lemma 8.1).
 *        - Picks a random endpoint v of e.
 *        - Picks type randomly from {3, 4} if degree(v) == 3, else from {3, 4, 5}.
 *        - Deletes 0, 1, or 2 cyclic successor edges around v to open a face of
 *          length `type` "above" e (marking them active[f] = 0).
 *        - Walks the `type` boundary edges of that face counter-clockwise starting
 *          at (v, e) and connects a new vertex u to each face vertex, inserting
 *          each new edge right after the corresponding boundary edge in INC[w]
 *          and appending to INC[u], while adding the new edges to U.
 */

(function (global) {
  'use strict';

  const { PlanarGraph, Urn } = global.MPG;

  /**
   * Optional deterministic PRNG (Mulberry32) if a numeric seed is provided.
   * Defaults to Math.random when seed is null/undefined.
   */
  function createRng(seed) {
    if (seed === null || seed === undefined || Number.isNaN(seed)) {
      return Math.random;
    }
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Chapter 8: Random_maximal_planar_graph(n)
   *
   * @param {number} n - Desired number of vertices (must be integer >= 4).
   * @param {number|null} [seed] - Optional integer seed for reproducible generation.
   * @returns {{
   *   graph: PlanarGraph,
   *   n: number,
   *   m: number,
   *   typeCounts: { 3: number, 4: number, 5: number }
   * }}
   */
  function randomMaximalPlanarGraph(n, seed = null) {
    if (!Number.isInteger(n) || n < 4) {
      throw new Error('Number of vertices n must be an integer >= 4.');
    }

    const rng = createRng(seed);
    // Lemma 8.1: at most 6 + 5(n - 4) <= 5n edges are ever created
    const maxEdges = Math.max(20, 5 * n + 10);
    const G = PlanarGraph.createEmbeddedK4(n + 2, maxEdges);

    const U = new Urn(maxEdges);
    const active = new Uint8Array(maxEdges + 1);
    G.forEachEdge((e) => {
      U.put(e);
      active[e] = 1;
    });

    const typeCounts = { 3: 0, 4: 0, 5: 0 };
    let remaining = n;

    while (remaining > 4) {
      // Draw a uniformly random active edge e from the urn (amortized O(1))
      let e;
      do {
        e = U.draw(rng);
      } while (active[e] === 0);
      U.put(e);

      // Choose v randomly as one of the two endpoints of e
      const v = rng() < 0.5 ? G.source[e] : G.target[e];

      // Choose inverse-reduction degree type
      let type;
      if (G.deg[v] === 3) {
        type = rng() < 0.5 ? 3 : 4;
      } else {
        const r = rng();
        type = r < 1 / 3 ? 3 : r < 2 / 3 ? 4 : 5;
      }
      typeCounts[type]++;

      // Open a face of length `type` "above" e by deleting 0, 1, or 2 edges
      if (type >= 4) {
        const fDel = G.cyclicIncidentSucc(e, v);
        G.removeEdge(fDel);
        active[fDel] = 0;
      }
      if (type === 5) {
        const fDel = G.cyclicIncidentSucc(e, v);
        G.removeEdge(fDel);
        active[fDel] = 0;
      }

      // Walk the `type` edges of the opened face counter-clockwise starting at (v, e).
      // Collecting the (w, f) pairs before splicing avoids the last step colliding
      // with the newly inserted edge behind `e` in INC[v].
      const faceBoundary = [];
      let f = e;
      let w = v;
      do {
        faceBoundary.push({ w, f });
        w = G.opposite(w, f);
        f = G.cyclicIncidentPred(f, w);
      } while (f !== e);

      // Create new vertex u and triangulate the opened face
      const u = G.newVertex();
      for (let i = 0; i < faceBoundary.length; i++) {
        const { w: bw, f: bf } = faceBoundary[i];
        // Insert g = {u, bw} at the end of INC[u] and right behind bf in INC[bw]
        const g = G.newEdge(u, bw, 0, bf);
        active[g] = 1;
        U.put(g);
      }

      remaining -= 1;
    }

    return {
      graph: G,
      n: G.numVertices,
      m: G.numEdges,
      typeCounts,
    };
  }

  global.MPG = global.MPG || {};
  global.MPG.randomMaximalPlanarGraph = randomMaximalPlanarGraph;
})(typeof window !== 'undefined' ? window : globalThis);
