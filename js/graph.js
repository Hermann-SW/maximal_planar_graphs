/**
 * @file js/graph.js
 * @description Chapter 3 Data Structures from IAI-TR-93-10:
 *   "A simple linear time algorithm for embedding maximal planar graphs"
 *   (Hermann Stamm-Wilbrandt, Universität Bonn, 1993).
 *
 * Implements all O(1)-per-operation graph primitives required for linear-time
 * embedding, maximal planarity testing, straight-line drawing, horvert layout,
 * and random maximal planar graph generation:
 *
 *   1. PlanarGraph — doubly linked vertex/edge lists and doubly linked cyclic
 *      incidence lists INC[v] with half-edge slots so vertices and edges can be
 *      removed and later reinserted in O(1) time preserving their integer IDs.
 *   2. VertexSet (Lemma 3.1) — O(1) insert, remove, member, empty, choose, iterate.
 *   3. Compaction (Definition 2, Lemma 3.2, Corollary 3.3) — 5-bounded compaction
 *      supporting O(1) edge adjacency queries {u, v} in E.
 *   4. Urn (Definition 3, Lemma 3.4) — O(1) put, random draw, empty, clear.
 *   5. parseLedaGraph — parser for LEDA.GRAPH (.u / .gw) files in ./graphs/.
 */

(function (global) {
  'use strict';

  /**
   * Doubly-linked-list-backed vertex set with O(1) membership, insertion,
   * deletion, arbitrary element choice, and iteration (Lemma 3.1).
   */
  class VertexSet {
    /**
     * @param {number} maxVertexId - Maximum vertex ID (1-based).
     */
    constructor(maxVertexId) {
      this.maxVertexId = maxVertexId;
      this.prev = new Int32Array(maxVertexId + 1);
      this.next = new Int32Array(maxVertexId + 1);
      this.inSet = new Uint8Array(maxVertexId + 1);
      this.head = 0;
      this.tail = 0;
      this.size = 0;
    }

    /** O(1): N = N U {v} */
    insert(v) {
      if (this.inSet[v]) return;
      this.inSet[v] = 1;
      this.prev[v] = this.tail;
      this.next[v] = 0;
      if (this.tail !== 0) {
        this.next[this.tail] = v;
      } else {
        this.head = v;
      }
      this.tail = v;
      this.size++;
    }

    /** O(1): N = N - {v} */
    remove(v) {
      if (!this.inSet[v]) return;
      this.inSet[v] = 0;
      const p = this.prev[v];
      const n = this.next[v];
      if (p !== 0) this.next[p] = n;
      else this.head = n;
      if (n !== 0) this.prev[n] = p;
      else this.tail = p;
      this.prev[v] = 0;
      this.next[v] = 0;
      this.size--;
    }

    /** O(1): v in N? */
    member(v) {
      return this.inSet[v] === 1;
    }

    /** O(1): N == empty? */
    empty() {
      return this.size === 0;
    }

    /** O(1): returns any v in N, or 0 if empty */
    choose() {
      return this.head;
    }

    /** Iterates over all vertices currently in N (safe against removing current). */
    forEach(fn) {
      let cur = this.head;
      while (cur !== 0) {
        const nxt = this.next[cur];
        fn(cur);
        cur = nxt;
      }
    }
  }

  /**
   * 5-bounded compaction COMPACT[v] (Definition 2, Lemma 3.2, Corollary 3.3).
   * For every edge e = {u, v}, e belongs to exactly one of COMPACT[u] or COMPACT[v],
   * and |COMPACT[v]| <= 5 for all v, enabling O(1) edge lookup findEdge(u, v).
   */
  class Compaction {
    /**
     * @param {PlanarGraph} G
     */
    constructor(G) {
      this.G = G;
      /** @type {number[][]} */
      this.lists = Array.from({ length: G.maxVertices + 1 }, () => []);
      /** Tracks which vertex currently owns edge e in COMPACT (0 if none). */
      this.owner = new Int32Array(G.maxEdges + 1);
    }

    /** Assigns edge e to COMPACT[v]. */
    add(v, e) {
      const prevOwner = this.owner[e];
      if (prevOwner !== 0) {
        this.remove(e);
      }
      this.lists[v].push(e);
      this.owner[e] = v;
    }

    /** Removes edge e from whichever COMPACT[v] holds it (O(1) since |COMPACT[v]| <= 5). */
    remove(e) {
      const v = this.owner[e];
      if (v === 0) return;
      const arr = this.lists[v];
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === e) {
          arr[i] = arr[arr.length - 1];
          arr.pop();
          break;
        }
      }
      this.owner[e] = 0;
    }

    /**
     * O(1) edge lookup (Corollary 3.3): examines COMPACT[u] U COMPACT[v]
     * (at most 10 edges total) and returns edge ID of {u, v}, or 0 if absent.
     */
    findEdge(u, v) {
      const G = this.G;
      const lu = this.lists[u];
      for (let i = 0; i < lu.length; i++) {
        const e = lu[i];
        if (G.opposite(u, e) === v) return e;
      }
      const lv = this.lists[v];
      for (let i = 0; i < lv.length; i++) {
        const e = lv[i];
        if (G.opposite(v, e) === u) return e;
      }
      return 0;
    }
  }

  /**
   * Constant-time Urn data structure (Definition 3, Lemma 3.4).
   * Used by Chapter 8 (Random_maximal_planar_graph) to draw random active edges.
   */
  class Urn {
    /**
     * @param {number} capacity - Maximum number of elements.
     */
    constructor(capacity) {
      this.A = new Int32Array(capacity + 1); // 1-indexed as in Lemma 3.4
      this.actual = 0;
    }

    /** O(1): inserts element x into the urn. */
    put(x) {
      this.actual += 1;
      this.A[this.actual] = x;
    }

    /** O(1): removes and returns a uniformly random element from the urn. */
    draw(rng = Math.random) {
      if (this.actual === 0) return 0;
      const k = 1 + Math.floor(rng() * this.actual);
      const x = this.A[k];
      this.A[k] = this.A[this.actual];
      this.actual -= 1;
      return x;
    }

    /** O(1): returns true iff the urn is empty. */
    empty() {
      return this.actual === 0;
    }

    /** O(1): clears all entries. */
    clear() {
      this.actual = 0;
    }
  }

  /**
   * Undirected graph with doubly linked vertex list, edge list, and cyclic
   * counter-clockwise incidence lists INC[v] (Chapter 3).
   *
   * Each edge e has two half-edge slots:
   *   slot 2*e     lives in INC[source[e]]
   *   slot 2*e + 1 lives in INC[target[e]]
   * Using two explicit half-edge slots guarantees O(1) splice/unsplice and safely
   * represents even self-loops (for Chapter 6 Test 1b detection).
   *
   * Removing a vertex or edge leaves source[e] and target[e] intact so it can be
   * reinserted by its original integer ID in O(1) during PHASE_III.
   */
  class PlanarGraph {
    /**
     * @param {number} maxVertices - Capacity for vertex IDs (1..maxVertices).
     * @param {number} maxEdges - Capacity for edge IDs (1..maxEdges).
     */
    constructor(maxVertices, maxEdges) {
      this.maxVertices = Math.max(4, maxVertices);
      this.maxEdges = Math.max(20, maxEdges);

      // Doubly linked list of active vertices
      this.vPrev = new Int32Array(this.maxVertices + 1);
      this.vNext = new Int32Array(this.maxVertices + 1);
      this.vInGraph = new Uint8Array(this.maxVertices + 1);
      this.vFirst = 0;
      this.vLast = 0;
      this.numVertices = 0;
      this.nextVertexId = 1;

      // Doubly linked incidence list INC[v] (stores half-edge IDs: 2*e or 2*e+1)
      this.incFirst = new Int32Array(this.maxVertices + 1);
      this.incLast = new Int32Array(this.maxVertices + 1);
      this.deg = new Int32Array(this.maxVertices + 1);

      // Doubly linked list of active edges
      this.ePrev = new Int32Array(this.maxEdges + 1);
      this.eNext = new Int32Array(this.maxEdges + 1);
      this.eInGraph = new Uint8Array(this.maxEdges + 1);
      this.eFirst = 0;
      this.eLast = 0;
      this.numEdges = 0;
      this.nextEdgeId = 1;

      // Edge endpoints (preserved across removal/reinsertion per Chapter 3)
      this.source = new Int32Array(this.maxEdges + 1);
      this.target = new Int32Array(this.maxEdges + 1);

      // Half-edge doubly linked pointers inside INC[v]
      const maxHalf = 2 * (this.maxEdges + 1);
      this.hPrev = new Int32Array(maxHalf);
      this.hNext = new Int32Array(maxHalf);
    }

    /** Creates a new vertex with the next unused positive ID (starting at 1). */
    newVertex() {
      const v = this.nextVertexId++;
      this._linkVertex(v);
      return v;
    }

    /** Reinserts a previously removed vertex v in O(1) time. */
    reinsertVertex(v) {
      if (this.vInGraph[v]) return v;
      this.incFirst[v] = 0;
      this.incLast[v] = 0;
      this.deg[v] = 0;
      this._linkVertex(v);
      return v;
    }

    _linkVertex(v) {
      this.vInGraph[v] = 1;
      this.vPrev[v] = this.vLast;
      this.vNext[v] = 0;
      if (this.vLast !== 0) this.vNext[this.vLast] = v;
      else this.vFirst = v;
      this.vLast = v;
      this.numVertices++;
    }

    /** Removes vertex v from the graph (assumes INC[v] is already empty). */
    removeVertex(v) {
      if (!this.vInGraph[v]) return;
      this.vInGraph[v] = 0;
      const p = this.vPrev[v];
      const n = this.vNext[v];
      if (p !== 0) this.vNext[p] = n;
      else this.vFirst = n;
      if (n !== 0) this.vPrev[n] = p;
      else this.vLast = p;
      this.vPrev[v] = 0;
      this.vNext[v] = 0;
      this.numVertices--;
    }

    /**
     * Returns the half-edge slot belonging to vertex v for edge e.
     * Note: for a non-self-loop edge e = {u, v}, source[e] uses 2*e and target[e] uses 2*e+1.
     */
    halfEdgeFor(e, v) {
      return this.source[e] === v ? (e << 1) : ((e << 1) | 1);
    }

    /** Returns the edge ID from a half-edge slot h. */
    edgeOfHalf(h) {
      return h >> 1;
    }

    /** Returns the other endpoint of edge e opposite to vertex v. */
    opposite(v, e) {
      return this.source[e] === v ? this.target[e] : this.source[e];
    }

    /**
     * Creates a new edge {u, v}.
     * Optional afterEdgeU / afterEdgeV specify the edge in INC[u] / INC[v]
     * immediately after which the new edge should be inserted (0 = append at end).
     */
    newEdge(u, v, afterEdgeU = 0, afterEdgeV = 0) {
      const e = this.nextEdgeId++;
      this.source[e] = u;
      this.target[e] = v;
      this._linkEdge(e, afterEdgeU, afterEdgeV);
      return e;
    }

    /**
     * Reinserts a previously removed edge e in O(1) time.
     * afterEdgeU / afterEdgeV specify insertion positions in INC[source[e]] / INC[target[e]]
     * (0 = append at end of the respective INC list).
     */
    reinsertEdge(e, afterEdgeU = 0, afterEdgeV = 0) {
      if (this.eInGraph[e]) return e;
      this._linkEdge(e, afterEdgeU, afterEdgeV);
      return e;
    }

    _linkEdge(e, afterEdgeU, afterEdgeV) {
      const u = this.source[e];
      const v = this.target[e];

      // Link into global edge list
      this.eInGraph[e] = 1;
      this.ePrev[e] = this.eLast;
      this.eNext[e] = 0;
      if (this.eLast !== 0) this.eNext[this.eLast] = e;
      else this.eFirst = e;
      this.eLast = e;
      this.numEdges++;

      // Link half-edges into INC[u] and INC[v]
      const hU = e << 1;
      const hV = hU | 1;
      const afterHU = afterEdgeU !== 0 ? this.halfEdgeFor(afterEdgeU, u) : 0;
      this._insertHalfAfter(u, hU, afterHU);
      const afterHV = afterEdgeV !== 0 ? this.halfEdgeFor(afterEdgeV, v) : 0;
      this._insertHalfAfter(v, hV, afterHV);
    }

    /** Inserts half-edge h into INC[v] immediately after half-edge afterH (0 = append). */
    _insertHalfAfter(v, h, afterH) {
      if (afterH === 0) {
        const last = this.incLast[v];
        this.hPrev[h] = last;
        this.hNext[h] = 0;
        if (last !== 0) this.hNext[last] = h;
        else this.incFirst[v] = h;
        this.incLast[v] = h;
      } else {
        const nxt = this.hNext[afterH];
        this.hPrev[h] = afterH;
        this.hNext[h] = nxt;
        this.hNext[afterH] = h;
        if (nxt !== 0) this.hPrev[nxt] = h;
        else this.incLast[v] = h;
      }
      this.deg[v]++;
    }

    /** Unlinks half-edge h from INC[v] in O(1). */
    _unlinkHalf(v, h) {
      const p = this.hPrev[h];
      const n = this.hNext[h];
      if (p !== 0) this.hNext[p] = n;
      else this.incFirst[v] = n;
      if (n !== 0) this.hPrev[n] = p;
      else this.incLast[v] = p;
      this.hPrev[h] = 0;
      this.hNext[h] = 0;
      this.deg[v]--;
    }

    /** Removes edge e from the graph in O(1), preserving source[e] and target[e]. */
    removeEdge(e) {
      if (!this.eInGraph[e]) return;
      const u = this.source[e];
      const v = this.target[e];

      this._unlinkHalf(u, e << 1);
      this._unlinkHalf(v, (e << 1) | 1);

      this.eInGraph[e] = 0;
      const p = this.ePrev[e];
      const n = this.eNext[e];
      if (p !== 0) this.eNext[p] = n;
      else this.eFirst = n;
      if (n !== 0) this.ePrev[n] = p;
      else this.eLast = p;
      this.ePrev[e] = 0;
      this.eNext[e] = 0;
      this.numEdges--;
    }

    /**
     * O(1): returns the cyclic counter-clockwise successor of edge e in INC[v].
     */
    cyclicIncidentSucc(e, v) {
      const h = this.halfEdgeFor(e, v);
      const nxt = this.hNext[h];
      return (nxt !== 0 ? nxt : this.incFirst[v]) >> 1;
    }

    /**
     * O(1): returns the cyclic counter-clockwise predecessor of edge e in INC[v].
     */
    cyclicIncidentPred(e, v) {
      const h = this.halfEdgeFor(e, v);
      const prv = this.hPrev[h];
      return (prv !== 0 ? prv : this.incLast[v]) >> 1;
    }

    /**
     * Reorders INC[v] to match the given array of incident edge IDs.
     * Used in PHASE_II to set the exact CCW embedding of K4.
     */
    setIncidenceOrder(v, orderedEdges) {
      // Unlink existing half-edges at v
      let h = this.incFirst[v];
      while (h !== 0) {
        const nxt = this.hNext[h];
        this.hPrev[h] = 0;
        this.hNext[h] = 0;
        h = nxt;
      }
      this.incFirst[v] = 0;
      this.incLast[v] = 0;
      this.deg[v] = 0;

      for (let i = 0; i < orderedEdges.length; i++) {
        const e = orderedEdges[i];
        const hv = this.halfEdgeFor(e, v);
        this._insertHalfAfter(v, hv, 0);
      }
    }

    /** Iterates over all active vertices (safe against removing current vertex). */
    forEachVertex(fn) {
      let v = this.vFirst;
      while (v !== 0) {
        const nxt = this.vNext[v];
        fn(v);
        v = nxt;
      }
    }

    /** Iterates over all active edges (safe against removing current edge). */
    forEachEdge(fn) {
      let e = this.eFirst;
      while (e !== 0) {
        const nxt = this.eNext[e];
        fn(e);
        e = nxt;
      }
    }

    /** Iterates over all edges in INC[v] in CCW order (safe against removing current). */
    forEachIncidentEdge(v, fn) {
      let h = this.incFirst[v];
      while (h !== 0) {
        const nxt = this.hNext[h];
        fn(h >> 1);
        h = nxt;
      }
    }

    /** Returns array of incident edge IDs in CCW order around v. */
    getIncidentEdges(v) {
      const res = [];
      let h = this.incFirst[v];
      while (h !== 0) {
        res.push(h >> 1);
        h = this.hNext[h];
      }
      return res;
    }

    /** Returns array of adjacent vertex IDs in CCW order around v. */
    getAdjacentNodes(v) {
      const res = [];
      let h = this.incFirst[v];
      while (h !== 0) {
        res.push(this.opposite(v, h >> 1));
        h = this.hNext[h];
      }
      return res;
    }

    /** Returns an array of all active vertex IDs. */
    getVertices() {
      const res = [];
      this.forEachVertex((v) => res.push(v));
      return res;
    }

    /** Returns an array of { id, u, v } for all active edges. */
    getEdges() {
      const res = [];
      this.forEachEdge((e) => res.push({ id: e, u: this.source[e], v: this.target[e] }));
      return res;
    }

    /** Returns a deep copy of this graph preserving vertex IDs and INC order. */
    clone() {
      const copy = new PlanarGraph(this.maxVertices, this.maxEdges);
      const idMap = new Int32Array(this.maxVertices + 1);
      // Preserve exact vertex IDs
      this.forEachVertex((v) => {
        copy._linkVertex(v);
        if (v >= copy.nextVertexId) copy.nextVertexId = v + 1;
        idMap[v] = v;
      });
      // Preserve edges
      this.forEachEdge((e) => {
        copy.source[e] = this.source[e];
        copy.target[e] = this.target[e];
        copy._linkEdge(e, 0, 0);
        if (e >= copy.nextEdgeId) copy.nextEdgeId = e + 1;
      });
      // Preserve exact INC[v] ordering
      this.forEachVertex((v) => {
        copy.setIncidenceOrder(v, this.getIncidentEdges(v));
      });
      return copy;
    }

    /**
     * Builds a fresh PlanarGraph from vertex count n and edge list [[u, v], ...].
     * Allocates 5*n edge slots (Lemma 5.4: at most 5|V| edges ever exist during reductions).
     */
    static fromEdgeList(n, edges) {
      const capE = Math.max(5 * n + 10, edges.length + 2 * n + 10);
      const G = new PlanarGraph(n + 2, capE);
      for (let i = 1; i <= n; i++) {
        G.newVertex();
      }
      for (let i = 0; i < edges.length; i++) {
        const [u, v] = edges[i];
        G.newEdge(u, v);
      }
      return G;
    }

    /**
     * Creates an embedded K4 with outer face (1, 2, 3) in CCW orientation
     * (1 = bottom-left, 2 = bottom-right, 3 = top, 4 = center).
     */
    static createEmbeddedK4(maxVertices = 4, maxEdges = 20) {
      const G = new PlanarGraph(maxVertices, maxEdges);
      const v1 = G.newVertex();
      const v2 = G.newVertex();
      const v3 = G.newVertex();
      const v4 = G.newVertex();

      const e12 = G.newEdge(v1, v2);
      const e23 = G.newEdge(v2, v3);
      const e31 = G.newEdge(v3, v1);
      const e14 = G.newEdge(v1, v4);
      const e24 = G.newEdge(v2, v4);
      const e34 = G.newEdge(v3, v4);

      // Counter-clockwise incidence lists around each vertex:
      // v1 (0,0):      -> v2 (0°),  -> v4 (30°),  -> v3 (60°)
      // v2 (1,0):      -> v3 (120°), -> v4 (150°), -> v1 (180°)
      // v3 (0.5,√3/2): -> v1 (240°), -> v4 (270°), -> v2 (300°)
      // v4 (center):   -> v1 (210°), -> v2 (330°), -> v3 (90°)
      G.setIncidenceOrder(v1, [e12, e14, e31]);
      G.setIncidenceOrder(v2, [e23, e24, e12]);
      G.setIncidenceOrder(v3, [e31, e34, e23]);
      G.setIncidenceOrder(v4, [e14, e24, e34]);
      return G;
    }
  }

  /**
   * Parses a LEDA.GRAPH file (.u or .gw format) as found in ./graphs/.
   *
   * Classic 1993 LEDA .u format:
   *   LEDA.GRAPH
   *   <node_type>
   *   <edge_type>
   *   <n>
   *   <n lines of node data>
   *   <m>
   *   <m lines of "u v [rev] data">
   *
   * Newer LEDA .gw format inserts "-1" (directed) or "-2" (undirected) before <n>.
   *
   * @param {string} text - Raw file contents.
   * @returns {{ n: number, edges: Array<[number, number]>, directed: boolean }}
   */
  function parseLedaGraph(text) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    if (lines.length < 5 || lines[0] !== 'LEDA.GRAPH') {
      throw new Error('Invalid LEDA.GRAPH header');
    }

    let idx = 3; // skip LEDA.GRAPH, node_type, edge_type
    let directed = false;
    if (lines[idx] === '-1' || lines[idx] === '-2') {
      directed = lines[idx] === '-1';
      idx++;
    }

    const n = parseInt(lines[idx++], 10);
    if (!Number.isInteger(n) || n < 0) {
      throw new Error('Invalid vertex count in LEDA.GRAPH');
    }

    // Skip n node attribute lines
    idx += n;

    const m = parseInt(lines[idx++], 10);
    if (!Number.isInteger(m) || m < 0) {
      throw new Error('Invalid edge count in LEDA.GRAPH');
    }

    const edges = [];
    for (let i = 0; i < m; i++) {
      const parts = lines[idx++].split(/\s+/);
      const u = parseInt(parts[0], 10);
      const v = parseInt(parts[1], 10);
      edges.push([u, v]);
    }

    return { n, edges, directed };
  }

  /**
   * Formats a PlanarGraph back into classic LEDA.GRAPH (.u) format.
   * @param {PlanarGraph} G
   * @returns {string}
   */
  function toLedaGraph(G) {
    const verts = G.getVertices();
    const edges = G.getEdges();
    const lines = ['LEDA.GRAPH', 'int', 'int', String(verts.length)];
    for (let i = 0; i < verts.length; i++) lines.push('0');
    lines.push(String(edges.length));
    for (const e of edges) lines.push(`${e.u} ${e.v} 0`);
    return lines.join('\n') + '\n';
  }

  global.MPG = global.MPG || {};
  global.MPG.VertexSet = VertexSet;
  global.MPG.Compaction = Compaction;
  global.MPG.Urn = Urn;
  global.MPG.PlanarGraph = PlanarGraph;
  global.MPG.parseLedaGraph = parseLedaGraph;
  global.MPG.toLedaGraph = toLedaGraph;
})(typeof window !== 'undefined' ? window : globalThis);
