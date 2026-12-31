/**
 * @file js/straightLine.js
 * @description Chapter 7 from IAI-TR-93-10:
 *   "Straight Line Drawing" (Read's method integrated into PHASE_I–PHASE_III).
 *
 * Computes real-valued 2D coordinates in [0, 1] x [0, sqrt(3)/2] in O(|V|) time
 * and O(|V|) space simultaneously with combinatorial maximal planar embedding:
 *
 *   1. Lemma 7.1 (findOuterFace): selects 3 vertices {o1, o2, o3} guaranteed to
 *      lie on a common triangular face and protects them from reduction in PHASE_I.
 *   2. PHASE_II: assigns equilateral outer triangle coordinates
 *      o1 = (0, 0), o2 = (1, 0), o3 = (1/2, sqrt(3)/2), and places the 4th
 *      vertex of K4 at the triangle centroid.
 *   3. PHASE_III: on each inverse reduction of vertex v with degree k:
 *        - k == 3: center (centroid) of triangle (x0, x1, x2).
 *        - k == 4: midpoint of the removed diagonal {x0, x2}.
 *        - k == 5: centroid of the permissible dark-shaded region inside the
 *          middle triangle (a, c, d) intersected with the kernel half-planes
 *          of pentagon (a, b, c, d, e), where {a, c} and {a, d} are the removed
 *          diagonals (page 11–12 of IAI-TR-93-10).
 */

(function (global) {
  'use strict';

  const {
    isSmall,
    isReducible,
    checkSimpleGraph,
    findReductionAnchorW,
    embedMaximalPlanar,
  } = global.MPG;

  /**
   * 2D orientation cross product: > 0 if (p1, p2, q) is counter-clockwise.
   */
  function cross2D(p1, p2, q) {
    return (p2.x - p1.x) * (q.y - p1.y) - (p2.y - p1.y) * (q.x - p1.x);
  }

  /**
   * Clips a convex polygon against the closed half-plane bounded by line (p1, p2)
   * containing interiorRef (Sutherland–Hodgman in O(|poly|) = O(1) time).
   *
   * @param {Array<{x: number, y: number}>} poly
   * @param {{x: number, y: number}} p1
   * @param {{x: number, y: number}} p2
   * @param {{x: number, y: number}} interiorRef
   * @returns {Array<{x: number, y: number}>}
   */
  function clipPolygonByHalfPlane(poly, p1, p2, interiorRef) {
    if (poly.length === 0) return [];
    const refVal = cross2D(p1, p2, interiorRef);
    if (Math.abs(refVal) < 1e-15) return poly;
    const sign = refVal > 0 ? 1 : -1;

    const isInside = (pt) => cross2D(p1, p2, pt) * sign >= -1e-12;

    const intersect = (a, b) => {
      const da = cross2D(p1, p2, a) * sign;
      const db = cross2D(p1, p2, b) * sign;
      const denom = da - db;
      if (Math.abs(denom) < 1e-15) return { x: 0.5 * (a.x + b.x), y: 0.5 * (a.y + b.y) };
      const t = da / denom;
      return {
        x: a.x + t * (b.x - a.x),
        y: a.y + t * (b.y - a.y),
      };
    };

    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const cur = poly[i];
      const nxt = poly[(i + 1) % n];
      const curIn = isInside(cur);
      const nxtIn = isInside(nxt);
      if (curIn && nxtIn) {
        out.push(nxt);
      } else if (curIn && !nxtIn) {
        out.push(intersect(cur, nxt));
      } else if (!curIn && nxtIn) {
        out.push(intersect(cur, nxt));
        out.push(nxt);
      }
    }
    return out;
  }

  /**
   * Computes the area-weighted centroid of a convex polygon (strictly interior
   * whenever the polygon has positive area).
   */
  function polygonCentroid(poly) {
    let area2 = 0;
    let cx = 0;
    let cy = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const cr = a.x * b.y - b.x * a.y;
      area2 += cr;
      cx += (a.x + b.x) * cr;
      cy += (a.y + b.y) * cr;
    }
    if (Math.abs(area2) > 1e-15) {
      return { x: cx / (3 * area2), y: cy / (3 * area2) };
    }
    // Fallback to vertex average
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    return { x: sx / n, y: sy / n };
  }

  /**
   * Chapter 7, degree-5 vertex placement (pages 11–12):
   * Given pentagon (a, b, c, d, e) with removed diagonals {a, c} and {a, d},
   * computes the permissible visibility region inside middle triangle (a, c, d):
   *   K = triangle(a, c, d) ∩ H(a,b; c) ∩ H(b,c; a) ∩ H(d,e; a) ∩ H(e,a; d)
   * Every point in the interior of K sees all five vertices a, b, c, d, e without
   * intersecting any boundary edge of the pentagon. Returns the centroid of K.
   */
  function placeDegree5Vertex(a, b, c, d, e) {
    let poly = [a, c, d];
    poly = clipPolygonByHalfPlane(poly, a, b, c);
    poly = clipPolygonByHalfPlane(poly, b, c, a);
    poly = clipPolygonByHalfPlane(poly, d, e, a);
    poly = clipPolygonByHalfPlane(poly, e, a, d);

    if (poly.length >= 3) {
      return polygonCentroid(poly);
    }

    // Numerical safeguard (should never trigger for valid planar embeddings):
    // approach a strictly inside the middle triangle along the bisector of (c, d)
    const midCD = { x: 0.5 * (c.x + d.x), y: 0.5 * (c.y + d.y) };
    return {
      x: a.x + 0.05 * (midCD.x - a.x),
      y: a.y + 0.05 * (midCD.y - a.y),
    };
  }

  /**
   * Lemma 7.1: Finds 3 vertices [o1, o2, o3] guaranteed to lie on a common
   * triangular face in any planar embedding of G, in linear time.
   *
   * @param {PlanarGraph} G
   * @returns {number[]|null}
   */
  function findOuterFace(G) {
    if (G.numVertices < 4 || G.numEdges !== 3 * G.numVertices - 6) {
      return null;
    }
    if (!checkSimpleGraph(G).ok) {
      return null;
    }

    // Find any reducible vertex o1
    let o1 = 0;
    G.forEachVertex((v) => {
      if (o1 === 0 && isReducible(G, v, null)) {
        o1 = v;
      }
    });
    if (o1 === 0) return null;

    const d = G.deg[o1];
    if (d < 3) return null;

    const H = G.getAdjacentNodes(o1);
    if (d === 3) {
      // Any two neighbors of a degree-3 vertex share a triangular face with o1
      return [o1, H[0], H[1]];
    }

    // d in {4, 5}: find o2 in N(o1) with exactly 2 neighbors in N(o1) (Lemma 2.7 & 4.2)
    const mark = new Int32Array(G.maxVertices + 1);
    const anchor = findReductionAnchorW(G, H, mark, 1);
    if (!anchor.ok) return null;

    const o2 = anchor.w;
    // Choose o3 in N(o1) ∩ N(o2)
    if (isSmall(G, o2)) {
      let o3 = 0;
      G.forEachIncidentEdge(o2, (e) => {
        const y = G.opposite(o2, e);
        if (o3 === 0 && mark[y] === 1 && y !== o2) {
          o3 = y;
        }
      });
      if (o3 !== 0) return [o1, o2, o3];
    } else {
      // Lemma 4.2 fallback for d == 4: o2 is large, and the 2 small vertices
      // in H are both adjacent to o2 (so either is in N(o1) ∩ N(o2)).
      for (let i = 0; i < H.length; i++) {
        if (isSmall(G, H[i])) {
          return [o1, o2, H[i]];
        }
      }
    }

    return null;
  }

  /**
   * Chapter 7: Maximal_planar_Straight_Line_Drawing(G)
   *
   * Runs Chapter 5 + Chapter 6 embedding/testing with Lemma 7.1 outer-face
   * protection and simultaneously computes a crossing-free straight-line drawing
   * of G inside the unit equilateral triangle.
   *
   * @param {PlanarGraph} G - Graph to test, embed (in-place), and draw.
   * @param {number[]|null} [forcedOuterFace] - Optional pre-selected outer face [o1, o2, o3].
   * @returns {{
   *   isMaximalPlanar: boolean,
   *   failedTest?: string,
   *   reason?: string,
   *   outerFace?: number[],
   *   coords?: Map<number, {x: number, y: number}>,
   *   reductionLog: Array<{ v: number, k: number }>
   * }}
   */
  function computeStraightLineDrawing(G, forcedOuterFace = null) {
    const outerFace = forcedOuterFace || findOuterFace(G);
    const coords = new Map();

    const result = embedMaximalPlanar(G, {
      outerFace,
      onPhaseIIComplete(_graph, { o1, o2, o3, v4 }) {
        // Place outer face vertices on the equilateral triangle (page 11–12)
        const p1 = { x: 0, y: 0 };
        const p2 = { x: 1, y: 0 };
        const p3 = { x: 0.5, y: Math.sqrt(3) / 2 };
        coords.set(o1, p1);
        coords.set(o2, p2);
        coords.set(o3, p3);
        // Place the 4th vertex of K4 at the center of triangle (o1, o2, o3)
        coords.set(v4, {
          x: (p1.x + p2.x + p3.x) / 3,
          y: (p1.y + p2.y + p3.y) / 3,
        });
      },
      onInverseReduction({ k, u, cycle }) {
        if (k === 3) {
          // Degree 3: centroid of the 3 neighbors (x0, x1, x2)
          const p0 = coords.get(cycle[0]);
          const p1 = coords.get(cycle[1]);
          const p2 = coords.get(cycle[2]);
          coords.set(u, {
            x: (p0.x + p1.x + p2.x) / 3,
            y: (p0.y + p1.y + p2.y) / 3,
          });
        } else if (k === 4) {
          // Degree 4: midpoint of removed diagonal {x0, x2}
          const a = coords.get(cycle[0]);
          const c = coords.get(cycle[2]);
          coords.set(u, {
            x: 0.5 * (a.x + c.x),
            y: 0.5 * (a.y + c.y),
          });
        } else {
          // Degree 5: centroid of the permissible kernel region inside triangle (a, c, d)
          const a = coords.get(cycle[0]);
          const b = coords.get(cycle[1]);
          const c = coords.get(cycle[2]);
          const d = coords.get(cycle[3]);
          const e = coords.get(cycle[4]);
          coords.set(u, placeDegree5Vertex(a, b, c, d, e));
        }
      },
    });

    if (!result.isMaximalPlanar) {
      return result;
    }

    return {
      ...result,
      coords,
    };
  }

  /**
   * Geometric verifier: checks that no two non-adjacent straight-line edges
   * intersect. Useful for automated verification of Chapter 7 drawings.
   *
   * @param {PlanarGraph} G
   * @param {Map<number, {x: number, y: number}>} coords
   * @returns {{ ok: boolean, crossings: Array<[number, number]> }}
   */
  function verifyNoCrossings(G, coords) {
    const edges = G.getEdges();
    const crossings = [];
    const eps = 1e-11;

    const segmentsIntersect = (a, b, c, d) => {
      const d1 = cross2D(a, b, c);
      const d2 = cross2D(a, b, d);
      const d3 = cross2D(c, d, a);
      const d4 = cross2D(c, d, b);
      if (
        ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
        ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
      ) {
        return true;
      }
      return false;
    };

    for (let i = 0; i < edges.length; i++) {
      const e1 = edges[i];
      const a = coords.get(e1.u);
      const b = coords.get(e1.v);
      for (let j = i + 1; j < edges.length; j++) {
        const e2 = edges[j];
        if (
          e1.u === e2.u ||
          e1.u === e2.v ||
          e1.v === e2.u ||
          e1.v === e2.v
        ) {
          continue;
        }
        const c = coords.get(e2.u);
        const d = coords.get(e2.v);
        if (segmentsIntersect(a, b, c, d)) {
          crossings.push([e1.id, e2.id]);
        }
      }
    }

    return { ok: crossings.length === 0, crossings };
  }

  global.MPG = global.MPG || {};
  global.MPG.findOuterFace = findOuterFace;
  global.MPG.placeDegree5Vertex = placeDegree5Vertex;
  global.MPG.computeStraightLineDrawing = computeStraightLineDrawing;
  global.MPG.verifyNoCrossings = verifyNoCrossings;
})(typeof window !== 'undefined' ? window : globalThis);
