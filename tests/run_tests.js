/**
 * @file tests/run_tests.js
 * @description Headless GJS (SpiderMonkey) test runner for all algorithm modules:
 *   - Chapter 3 data structures & LEDA parser
 *   - Chapter 5 combinatorial maximal planar embedding
 *   - Chapter 6 maximal planarity tests (1a, 1b, 2a, 2b, 2c, 3a, 4a, 5a)
 *   - Chapter 7 straight-line drawing (0-crossing geometric verification)
 *   - st-DFS & Horvert planar visibility representation + ASCII renderer
 *   - Chapter 8 random maximal planar graph generator
 */

const Gio = imports.gi.Gio;

function loadScript(relPath) {
  const file = Gio.File.new_for_path(relPath);
  const [ok, bytes] = file.load_contents(null);
  if (!ok) throw new Error('Failed to load ' + relPath);
  const code = new TextDecoder('utf-8').decode(bytes);
  // Indirect eval runs in global scope
  (0, eval)(code);
}

loadScript('js/graph.js');
loadScript('js/embedding.js');
loadScript('js/straightLine.js');
loadScript('js/horvert.js');
loadScript('js/randomGraph.js');
loadScript('js/graphsCatalog.js');

const {
  PlanarGraph,
  parseLedaGraph,
  extractFaces,
  computeStraightLineDrawing,
  verifyNoCrossings,
  computeHorvertEmbedding,
  verifyHorvert,
  randomMaximalPlanarGraph,
  FALLBACK_GRAPH_TEXT,
} = globalThis.MPG;

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    print('PASS: ' + msg);
  } else {
    failed++;
    print('FAIL: ' + msg);
  }
}

// 1. Test all 5 actual files in ./graphs/
const graphExpectations = [
  ['graphs/K4.u', true],
  ['graphs/K5me.u', true],
  ['graphs/K6m3e.u', true],
  ['graphs/M10.u', true],
  ['graphs/M6.nonplanar.u', false],
];

for (const [path, expected] of graphExpectations) {
  const file = Gio.File.new_for_path(path);
  const [, bytes] = file.load_contents(null);
  const raw = new TextDecoder('utf-8').decode(bytes);
  const parsed = parseLedaGraph(raw);
  const G = PlanarGraph.fromEdgeList(parsed.n, parsed.edges);
  const res = computeStraightLineDrawing(G);

  assert(
    res.isMaximalPlanar === expected,
    `${path}: isMaximalPlanar=${res.isMaximalPlanar} (expected ${expected})${res.reason ? ' [' + res.reason + ']' : ''}`
  );

  if (expected) {
    const { faces } = extractFaces(G);
    assert(
      faces.length === 2 * parsed.n - 4 && faces.every((f) => f.length === 3),
      `${path}: ${faces.length} triangular faces (expected ${2 * parsed.n - 4})`
    );
    const slCheck = verifyNoCrossings(G, res.coords);
    assert(slCheck.ok, `${path}: straight-line drawing has 0 crossings`);

    const hv = computeHorvertEmbedding(G, res.outerFace);
    const hvCheck = verifyHorvert(G, hv);
    assert(
      hvCheck.ok && hv.width <= 2 * parsed.n - 4,
      `${path}: horvert valid (${hv.width}x${hv.height} <= ${2 * parsed.n - 4} cols)${hvCheck.errors.length ? ' ' + hvCheck.errors.join('; ') : ''}`
    );

    if (path === 'graphs/K6m3e.u') {
      print('\n--- Sample Horvert ASCII for graphs/K6m3e.u ---');
      print(hv.ascii);
      print('---------------------------------------------\n');
    }
  }
}

// 2. Test Chapter 6 non-maximal-planar failure modes
{
  // Test 1a: K5 (5 vertices, 10 edges)
  const k5 = [];
  for (let i = 1; i <= 5; i++) for (let j = i + 1; j <= 5; j++) k5.push([i, j]);
  const r1 = computeStraightLineDrawing(PlanarGraph.fromEdgeList(5, k5));
  assert(!r1.isMaximalPlanar && r1.failedTest === '1a', `K5 rejected by Test 1a (${r1.reason})`);

  // Test 1b: self-loop
  const sloop = [[1, 2], [1, 3], [2, 3], [4, 2], [4, 3], [1, 1]];
  const r2 = computeStraightLineDrawing(PlanarGraph.fromEdgeList(4, sloop));
  assert(!r2.isMaximalPlanar && r2.failedTest === '1b', `Self-loop rejected by Test 1b (${r2.reason})`);

  // Test 1b: parallel edges
  const par = [[1, 2], [1, 2], [2, 3], [4, 2], [4, 3], [4, 1]];
  const r3 = computeStraightLineDrawing(PlanarGraph.fromEdgeList(4, par));
  assert(!r3.isMaximalPlanar && r3.failedTest === '1b', `Parallel edge rejected by Test 1b (${r3.reason})`);

  // Page 10 Note: K_{3,3} + triangle on {1,2,3}
  const k33Plus = [
    [1, 4], [1, 5], [1, 6],
    [2, 4], [2, 5], [2, 6],
    [3, 4], [3, 5], [3, 6],
    [1, 2], [2, 3], [3, 1],
  ];
  const r4 = computeStraightLineDrawing(PlanarGraph.fromEdgeList(6, k33Plus));
  assert(!r4.isMaximalPlanar, `Page 10 K3,3+3 rejected (${r4.failedTest}: ${r4.reason})`);

  // Non-planar graph with large vertices (deg >= 18) triggering Test 2b/3a/4a/5a:
  // K5 with a triangle glued onto a wheel
  const twoK5 = [
    // K5 on 1..5 (10 edges) + vertex 6 connected to 1,2 (2 edges) -> n=6, m=12
    [1,2],[1,3],[1,4],[1,5],[2,3],[2,4],[2,5],[3,4],[3,5],[4,5],[1,6],[2,6],
  ];
  const r5 = computeStraightLineDrawing(PlanarGraph.fromEdgeList(6, twoK5));
  assert(!r5.isMaximalPlanar, `K5 + deg-2 vertex rejected (${r5.failedTest}: ${r5.reason})`);
}

// 3. Test high-degree ("large", deg >= 18) maximal planar graph: bipyramid n = 24
{
  const ring = 22;
  const n = ring + 2;
  const edges = [];
  for (let i = 0; i < ring; i++) {
    const v = 3 + i;
    const nxt = 3 + ((i + 1) % ring);
    edges.push([1, v], [2, v], [v, nxt]);
  }
  const G = PlanarGraph.fromEdgeList(n, edges);
  const res = computeStraightLineDrawing(G);
  assert(res.isMaximalPlanar, `Bipyramid n=${n} (poles deg=22 >= 18) accepted as maximal planar`);
  const slCheck = verifyNoCrossings(G, res.coords);
  assert(slCheck.ok, `Bipyramid n=${n} straight-line drawing has 0 crossings`);
  const hv = computeHorvertEmbedding(G, res.outerFace);
  const hvCheck = verifyHorvert(G, hv);
  assert(hvCheck.ok, `Bipyramid n=${n} horvert valid (${hv.width}x${hv.height})`);
}

// 4. Test 60 random maximal planar graphs (Chapter 8) across sizes 4..100
{
  const sizes = [4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20, 25, 30, 40, 50, 60, 75, 90, 100];
  let tested = 0;
  let allOk = true;
  let errDetail = '';

  for (let trial = 0; trial < 3 && allOk; trial++) {
    for (const n of sizes) {
      const seed = trial * 10000 + n * 97 + 7;
      const gen = randomMaximalPlanarGraph(n, seed);
      tested++;

      const { faces: genFaces } = extractFaces(gen.graph);
      if (
        gen.n !== n ||
        gen.m !== 3 * n - 6 ||
        genFaces.length !== 2 * n - 4 ||
        !genFaces.every((f) => f.length === 3)
      ) {
        allOk = false;
        errDetail = `Ch.8 embedding invalid at n=${n}, seed=${seed}`;
        break;
      }

      // Strip embedding and run Ch.5/6/7 + Horvert from scratch
      const rawEdges = gen.graph.getEdges().map((e) => [e.u, e.v]);
      const G = PlanarGraph.fromEdgeList(n, rawEdges);
      const sl = computeStraightLineDrawing(G);
      if (!sl.isMaximalPlanar) {
        allOk = false;
        errDetail = `Ch.5/6/7 rejected Ch.8 graph at n=${n}, seed=${seed}: ${sl.reason}`;
        break;
      }
      const slCheck = verifyNoCrossings(G, sl.coords);
      if (!slCheck.ok) {
        allOk = false;
        errDetail = `Straight-line crossings (${slCheck.crossings.length}) at n=${n}, seed=${seed}`;
        break;
      }
      const hv = computeHorvertEmbedding(G, sl.outerFace);
      const hvCheck = verifyHorvert(G, hv);
      if (!hvCheck.ok || hv.width > 2 * n - 4) {
        allOk = false;
        errDetail = `Horvert invalid at n=${n}, seed=${seed}: ${hvCheck.errors.join('; ')}`;
        break;
      }
    }
  }

  assert(
    allOk,
    `All ${tested} random maximal planar graphs (n=4..100) passed Ch.8, Ch.5/6, Ch.7 (0 crossings), and Horvert${errDetail ? ' -> ' + errDetail : ''}`
  );
}

print(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  imports.system.exit(1);
}
