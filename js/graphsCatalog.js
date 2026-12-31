/**
 * @file js/graphsCatalog.js
 * @description Catalog and offline fallback copies for the LEDA graph files in
 *   ./graphs/. Over HTTP(S), the app fetches ./graphs/manifest.json and the raw
 *   .u files directly; when opened via file://, these fallback entries keep the
 *   app fully functional without CORS errors.
 */

(function (global) {
  'use strict';

  const FALLBACK_MANIFEST = {
    default: 'graphs/K6m3e.u',
    graphs: [
      {
        path: 'graphs/K6m3e.u',
        name: 'K6m3e.u',
        description: 'K6 minus 3 edges (6 vertices, 12 edges — maximal planar)',
      },
      {
        path: 'graphs/K4.u',
        name: 'K4.u',
        description: 'K4 (4 vertices, 6 edges — smallest maximal planar graph)',
      },
      {
        path: 'graphs/K5me.u',
        name: 'K5me.u',
        description: 'K5 minus 1 edge (5 vertices, 9 edges — maximal planar)',
      },
      {
        path: 'graphs/M10.u',
        name: 'M10.u',
        description: 'M10 (10 vertices, 24 edges — maximal planar)',
      },
      {
        path: 'graphs/M6.nonplanar.u',
        name: 'M6.nonplanar.u',
        description: 'M6 non-planar (6 vertices, 12 edges — fails Chapter 6 test)',
      },
    ],
  };

  const FALLBACK_GRAPH_TEXT = {
    'graphs/K4.u': `LEDA.GRAPH
int
int
4
0
0
0
0
6
1 2 0
1 3 0
2 3 0
4 2 0
4 3 0
4 1 0
`,
    'graphs/K5me.u': `LEDA.GRAPH
int
int
5
0
0
0
0
0
9
1 2 0
1 3 0
2 3 0
4 2 0
4 1 0
5 3 0
5 1 0
5 4 0
5 2 0
`,
    'graphs/K6m3e.u': `LEDA.GRAPH
int
int
6
0
0
0
0
0
0
12
1 2 0
1 3 0
2 3 0
4 2 0
4 1 0
5 3 0
5 1 0
5 4 0
5 2 0
6 1 0
6 2 0
6 4 0
`,
    'graphs/M10.u': `LEDA.GRAPH
int
int
10
0
0
0
0
0
0
0
0
0
0
24
1 2 0
1 3 0
2 3 0
4 1 0
5 1 0
5 4 0
6 1 0
6 2 0
6 4 0
7 5 0
7 6 0
7 2 0
7 3 0
8 3 0
8 1 0
8 5 0
8 7 0
9 8 0
9 1 0
9 5 0
10 7 0
10 5 0
10 4 0
10 6 0
`,
    'graphs/M6.nonplanar.u': `LEDA.GRAPH
int
int
6
0
0
0
0
0
0
12
1 2 0
1 3 0
2 3 0
4 2 0
4 1 0
5 3 0
5 1 0
5 4 0
5 2 0
1 6 0
3 6 0
4 6 0
`,
  };

  global.MPG = global.MPG || {};
  global.MPG.FALLBACK_MANIFEST = FALLBACK_MANIFEST;
  global.MPG.FALLBACK_GRAPH_TEXT = FALLBACK_GRAPH_TEXT;
})(typeof window !== 'undefined' ? window : globalThis);
