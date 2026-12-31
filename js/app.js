/**
 * @file js/app.js
 * @description Browser application controller integrating Cytoscape.js with
 *   all maximal planar graph algorithms:
 *     - Chapter 5: Combinatorial maximal planar embedding
 *     - Chapter 6: Linear-time maximal planarity test
 *     - Chapter 7: Straight-line drawing
 *     - Chapter 8: Random maximal planar graph generation
 *     - st-DFS & Horvert planar visibility representation
 *
 * Defaults:
 *   - Selected graph: graphs/K6m3e.u
 *   - Representation: Straight-line drawing (Chapter 7)
 */

(function (global) {
  'use strict';

  const {
    PlanarGraph,
    parseLedaGraph,
    toLedaGraph,
    extractFaces,
    computeStraightLineDrawing,
    computeHorvertEmbedding,
    randomMaximalPlanarGraph,
    FALLBACK_MANIFEST,
    FALLBACK_GRAPH_TEXT,
  } = global.MPG;

  // Application state
  const state = {
    cy: null,
    mode: 'straight', // default: 'straight' | 'horvert'
    showOuterFace: true,
    activeTab: 'ascii',
    currentSourceLabel: 'graphs/K6m3e.u',
    inputN: 0,
    inputEdges: [],
    embeddedGraph: null,
    planarityResult: null,
    straightCoords: null,
    horvertResult: null,
    computeMs: 0,
    randomMeta: null,
  };

  // DOM references
  const dom = {};

  function cacheDom() {
    dom.graphSelect = document.getElementById('graphSelect');
    dom.graphDesc = document.getElementById('graphDesc');
    dom.randomNodes = document.getElementById('randomNodes');
    dom.btnGenerate = document.getElementById('btnGenerate');
    dom.btnDownloadLeda = document.getElementById('btnDownloadLeda');
    dom.btnHorvert = document.getElementById('btnHorvert');
    dom.btnStraight = document.getElementById('btnStraight');
    dom.chkOuterFace = document.getElementById('chkOuterFace');
    dom.statusBadge = document.getElementById('statusBadge');
    dom.metricV = document.getElementById('metricV');
    dom.metricE = document.getElementById('metricE');
    dom.metricF = document.getElementById('metricF');
    dom.metricOuter = document.getElementById('metricOuter');
    dom.metricGrid = document.getElementById('metricGrid');
    dom.metricTime = document.getElementById('metricTime');
    dom.canvasLegend = document.getElementById('canvasLegend');
    dom.nonplanarBanner = document.getElementById('nonplanarBanner');
    dom.btnFit = document.getElementById('btnFit');
    dom.btnResetSelection = document.getElementById('btnResetSelection');
    dom.inspector = document.getElementById('inspector');
    dom.inspectorBody = document.getElementById('inspectorBody');
    dom.btnToggleInspector = document.getElementById('btnToggleInspector');
    dom.btnCopyInspector = document.getElementById('btnCopyInspector');
    dom.tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
    dom.fileUpload = document.getElementById('fileUpload');
    dom.modalBackdrop = document.getElementById('codeModalBackdrop');
    dom.modalTitle = document.getElementById('codeModalTitle');
    dom.modalRawLink = document.getElementById('codeModalRawLink');
    dom.modalCode = document.getElementById('codeModalContent');
    dom.btnCopyCode = document.getElementById('btnCopyCode');
    dom.btnCloseModal = document.getElementById('btnCloseModal');
  }

  /**
   * Initializes the Cytoscape.js instance with styles supporting both:
   *   1. Horvert mode (horizontal vertex bars + exact vertical edges via
   *      source-endpoint / target-endpoint + locked column/row guide labels)
   *   2. Straight-line mode (circular vertices + straight crossing-free edges)
   */
  function initCytoscape() {
    state.cy = cytoscape({
      container: document.getElementById('cy'),
      elements: [],
      wheelSensitivity: 0.25,
      minZoom: 0.15,
      maxZoom: 6,
      style: [
        // --- Guide labels (row L1..Ln and column 1..W in horvert mode) ---
        {
          selector: 'node.guide',
          style: {
            shape: 'rectangle',
            width: 1,
            height: 1,
            'background-opacity': 0,
            'border-width': 0,
            label: 'data(label)',
            color: '#475569',
            'font-family': 'JetBrains Mono, Fira Code, ui-monospace, monospace',
            'font-size': 12,
            'font-weight': 600,
            'text-valign': 'center',
            'text-halign': 'center',
            events: 'no',
          },
        },
        {
          selector: 'node.guide-row',
          style: {
            'text-halign': 'left',
            'text-margin-x': -8,
            color: '#334155',
          },
        },
        {
          selector: 'node.guide-col',
          style: {
            'text-valign': 'top',
            'text-margin-y': -6,
            color: '#64748b',
          },
        },

        // --- Straight-line drawing nodes ---
        {
          selector: 'node.straight-node',
          style: {
            shape: 'ellipse',
            width: 'data(nodeSize)',
            height: 'data(nodeSize)',
            'background-color': '#0284c7',
            'border-width': 2.5,
            'border-color': '#0f172a',
            label: 'data(label)',
            color: '#ffffff',
            'font-size': 'data(fontSize)',
            'font-weight': 700,
            'text-valign': 'center',
            'text-halign': 'center',
          },
        },
        {
          selector: 'node.straight-node.outer-vertex',
          style: {
            'background-color': '#d97706',
            'border-color': '#78350f',
          },
        },

        // --- Horvert horizontal bar nodes ---
        {
          selector: 'node.horvert-node',
          style: {
            shape: 'round-rectangle',
            width: 'data(barWidth)',
            height: 26,
            'background-color': '#0284c7',
            'border-width': 2,
            'border-color': '#0f172a',
            label: 'data(label)',
            color: '#ffffff',
            'font-family': 'JetBrains Mono, ui-monospace, monospace',
            'font-size': 12.5,
            'font-weight': 700,
            'text-valign': 'center',
            'text-halign': 'center',
            'z-index': 20,
          },
        },
        {
          selector: 'node.horvert-node.outer-vertex',
          style: {
            'background-color': '#d97706',
            'border-color': '#78350f',
          },
        },
        {
          selector: 'node.horvert-node.st-endpoint',
          style: {
            'background-color': '#0f766e',
            'border-color': '#134e4a',
          },
        },

        // --- Non-planar fallback nodes ---
        {
          selector: 'node.nonplanar-node',
          style: {
            shape: 'ellipse',
            width: 34,
            height: 34,
            'background-color': '#b91c1c',
            'border-width': 2,
            'border-color': '#450a0a',
            label: 'data(label)',
            color: '#ffffff',
            'font-size': 13,
            'font-weight': 700,
            'text-valign': 'center',
            'text-halign': 'center',
          },
        },

        // --- Straight-line edges ---
        {
          selector: 'edge.straight-edge',
          style: {
            'curve-style': 'straight',
            width: 2,
            'line-color': '#334155',
            opacity: 0.9,
          },
        },
        {
          selector: 'edge.straight-edge.outer-edge',
          style: {
            width: 3,
            'line-color': '#b45309',
          },
        },

        // --- Horvert vertical edges (exact column attachment via endpoints) ---
        // Note: arrow shapes must be 'none' (gap = 0) so Cytoscape does not
        // pull endpoints along the diagonal vector toward the opposite node center.
        {
          selector: 'edge.horvert-edge',
          style: {
            'curve-style': 'straight',
            width: 2.5,
            'line-color': '#1e293b',
            'source-endpoint': 'data(sourceEndpoint)',
            'target-endpoint': 'data(targetEndpoint)',
            'source-distance-from-node': 0,
            'target-distance-from-node': 0,
            'source-arrow-shape': 'none',
            'target-arrow-shape': 'none',
            'z-index': 10,
          },
        },
        {
          selector: 'edge.horvert-edge.outer-edge',
          style: {
            width: 3,
            'line-color': '#b45309',
          },
        },
        {
          selector: 'edge.horvert-edge.st-edge',
          style: {
            width: 3,
            'line-color': '#0f766e',
          },
        },

        // --- Non-planar fallback edges ---
        {
          selector: 'edge.nonplanar-edge',
          style: {
            'curve-style': 'bezier',
            width: 2,
            'line-color': '#7f1d1d',
            opacity: 0.8,
          },
        },

        // --- Selection / interactive highlight ---
        {
          selector: '.highlighted',
          style: {
            'line-color': '#e11d48',
            'source-arrow-color': '#e11d48',
            'target-arrow-color': '#e11d48',
            'border-color': '#e11d48',
            'border-width': 3.5,
            'z-index': 50,
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.25,
          },
        },
      ],
    });

    // Click vertex or edge to highlight neighborhood & inspect details
    state.cy.on('tap', 'node', (evt) => {
      const node = evt.target;
      if (node.hasClass('guide')) return;
      highlightElement(node);
    });

    state.cy.on('tap', 'edge', (evt) => {
      highlightElement(evt.target);
    });

    state.cy.on('tap', (evt) => {
      if (evt.target === state.cy) {
        clearHighlights();
      }
    });
  }

  function clearHighlights() {
    if (!state.cy) return;
    state.cy.elements().removeClass('highlighted dimmed');
    updateCanvasLegend();
  }

  function highlightElement(ele) {
    const cy = state.cy;
    cy.elements().removeClass('highlighted dimmed');
    const hood = ele.closedNeighborhood();
    cy.elements().not('.guide').not(hood).addClass('dimmed');
    hood.addClass('highlighted');

    if (ele.isNode()) {
      const v = ele.data('vertexId');
      if (state.embeddedGraph && state.planarityResult && state.planarityResult.isMaximalPlanar) {
        const inc = state.embeddedGraph.getAdjacentNodes(v);
        const hv = state.horvertResult;
        const sc = state.straightCoords;
        const parts = [`Vertex ${v}`, `deg = ${inc.length}`, `CCW INC[${v}] = [${inc.join(', ')}]`];
        if (state.mode === 'horvert' && hv) {
          const bar = hv.vertexBars.get(v);
          parts.push(`st = L${bar.y}`, `cols [${bar.xMin}..${bar.xMax}]`);
        } else if (sc && sc.has(v)) {
          const p = sc.get(v);
          parts.push(`(${p.x.toFixed(4)}, ${p.y.toFixed(4)})`);
        }
        dom.canvasLegend.textContent = parts.join('  |  ');
      } else {
        dom.canvasLegend.textContent = `Vertex ${v}  |  deg = ${ele.degree()}`;
      }
    } else if (ele.isEdge()) {
      const u = ele.data('u');
      const v = ele.data('v');
      const col = ele.data('col');
      const extra = col !== undefined ? `  |  column x = ${col}` : '';
      dom.canvasLegend.textContent = `Edge {${u}, ${v}}${extra}`;
    }
  }

  /**
   * Loads ./graphs/manifest.json (falling back cleanly if opened via file://)
   * and populates the graph dropdown with graphs/K6m3e.u selected by default.
   */
  async function loadGraphManifest() {
    let manifest = FALLBACK_MANIFEST;
    try {
      const resp = await fetch('graphs/manifest.json');
      if (resp.ok) {
        manifest = await resp.json();
      }
    } catch (_err) {
      // Offline / file:// fallback
    }

    dom.graphSelect.innerHTML = '';
    for (const item of manifest.graphs) {
      const opt = document.createElement('option');
      opt.value = item.path;
      opt.textContent = item.path;
      opt.dataset.description = item.description || item.path;
      dom.graphSelect.appendChild(opt);
    }

    const defaultPath = manifest.default || 'graphs/K6m3e.u';
    dom.graphSelect.value = defaultPath;
    await loadGraphFromPath(defaultPath);
  }

  /**
   * Fetches and parses a LEDA .u graph from ./graphs/ (with offline fallback).
   */
  async function loadGraphFromPath(path) {
    let text = null;
    try {
      const resp = await fetch(path);
      if (resp.ok) {
        text = await resp.text();
      }
    } catch (_err) {
      // Fallback below
    }
    if (text === null && FALLBACK_GRAPH_TEXT[path]) {
      text = FALLBACK_GRAPH_TEXT[path];
    }
    if (text === null) {
      alert(`Could not load graph file: ${path}`);
      return;
    }

    const opt = Array.from(dom.graphSelect.options).find((o) => o.value === path);
    dom.graphDesc.textContent = opt ? opt.dataset.description : path;

    const parsed = parseLedaGraph(text);
    state.randomMeta = null;
    runPipelineAndRender(parsed.n, parsed.edges, path);
  }

  /**
   * Runs the full maximal planar graph pipeline on (n, edges):
   *   1. Chapter 5 & 6: Combinatorial maximal planar embedding + planarity test
   *   2. Chapter 7: Straight-line drawing (simultaneously with embedding)
   *   3. st-DFS & Horvert planar visibility representation
   * Then updates metrics, inspector tabs, and Cytoscape.js visualization.
   */
  function runPipelineAndRender(n, edges, sourceLabel) {
    state.currentSourceLabel = sourceLabel;
    state.inputN = n;
    state.inputEdges = edges;

    const t0 = performance.now();

    const G = PlanarGraph.fromEdgeList(n, edges);
    const slResult = computeStraightLineDrawing(G);

    state.planarityResult = slResult;
    if (slResult.isMaximalPlanar) {
      state.embeddedGraph = G;
      state.straightCoords = slResult.coords;
      state.horvertResult = computeHorvertEmbedding(G, slResult.outerFace);
    } else {
      state.embeddedGraph = null;
      state.straightCoords = null;
      state.horvertResult = null;
    }

    state.computeMs = performance.now() - t0;

    updateStatusAndMetrics();
    updateInspector();
    renderCurrentMode();
  }

  /**
   * Generates a random maximal planar graph per Chapter 8 (Random_maximal_planar_graph)
   * and feeds it into the embedding / straight-line / horvert pipeline.
   */
  function generateRandomGraph() {
    let n = parseInt(dom.randomNodes.value, 10);
    if (!Number.isInteger(n) || n < 4) {
      n = 4;
      dom.randomNodes.value = '4';
    } else if (n > 200) {
      n = 200;
      dom.randomNodes.value = '200';
    }

    const gen = randomMaximalPlanarGraph(n);
    const edges = gen.graph.getEdges().map((e) => [e.u, e.v]);
    state.randomMeta = gen.typeCounts;

    dom.graphDesc.textContent =
      `Chapter 8 random graph (n=${n}): inverse reductions deg 3: ${gen.typeCounts[3]}, deg 4: ${gen.typeCounts[4]}, deg 5: ${gen.typeCounts[5]}`;
    runPipelineAndRender(gen.n, edges, `Random_maximal_planar_graph(${n})`);
  }

  /**
   * Renders the active graph in Cytoscape.js according to state.mode
   * ('horvert' or 'straight'), or fallback layout if not maximal planar.
   */
  function renderCurrentMode() {
    const cy = state.cy;
    cy.batch(() => {
      cy.elements().remove();

      if (!state.planarityResult || !state.planarityResult.isMaximalPlanar) {
        dom.nonplanarBanner.textContent =
          `Not maximal planar (${state.planarityResult ? state.planarityResult.reason : 'invalid graph'}) — displaying unembedded input graph.`;
        dom.nonplanarBanner.classList.remove('hidden');

        const elements = [];
        for (let v = 1; v <= state.inputN; v++) {
          elements.push({
            data: { id: `v${v}`, vertexId: v, label: String(v) },
            classes: 'nonplanar-node',
          });
        }
        state.inputEdges.forEach(([u, v], idx) => {
          elements.push({
            data: { id: `e${idx}`, source: `v${u}`, target: `v${v}`, u, v },
            classes: 'nonplanar-edge',
          });
        });
        cy.add(elements);
      } else {
        dom.nonplanarBanner.classList.add('hidden');
        if (state.mode === 'horvert') {
          buildHorvertElements(cy);
        } else {
          buildStraightLineElements(cy);
        }
      }
    });

    if (!state.planarityResult || !state.planarityResult.isMaximalPlanar) {
      cy.layout({ name: 'circle', padding: 50, animate: false }).run();
    } else {
      cy.layout({ name: 'preset', fit: true, padding: 42 }).run();
    }

    updateCanvasLegend();
  }

  /**
   * Populates Cytoscape.js with the Horvert visibility representation:
   *   - Each vertex v is a horizontal bar centered at ((xMin + xMax)/2 * colStep, (n - y) * rowStep)
   *   - Each edge e = (u -> v) is an exact vertical line at column x(e) * colStep
   *     using source-endpoint / target-endpoint offsets relative to node centers.
   *   - Locked guide nodes display row levels "L<y> (<v>)" and column indices "1..W".
   */
  function buildHorvertElements(cy) {
    const hv = state.horvertResult;
    const n = state.embeddedGraph.numVertices;
    const outerSet = new Set(state.planarityResult.outerFace);

    const colStep = n > 30 ? 48 : 66;
    const rowStep = n > 30 ? 48 : 60;
    const barHalfH = 13;
    const barPad = 18;

    const elements = [];
    const nodeCenterX = new Map();

    // Column header guides (1..W) above the top row
    for (let c = 1; c <= hv.width; c++) {
      elements.push({
        data: { id: `gcol_${c}`, label: String(c) },
        position: { x: c * colStep, y: -36 },
        locked: true,
        selectable: false,
        grabbable: false,
        classes: 'guide guide-col',
      });
    }

    // Row guides and horizontal vertex bar nodes
    for (let y = 1; y <= n; y++) {
      const v = hv.stOrder[y - 1];
      const bar = hv.vertexBars.get(v);
      const posY = (n - y) * rowStep;

      // Left row label "L<y> (<v>)"
      elements.push({
        data: { id: `grow_${y}`, label: `L${y} (${v})` },
        position: { x: colStep - barPad - 12, y: posY },
        locked: true,
        selectable: false,
        grabbable: false,
        classes: 'guide guide-row',
      });

      const leftPx = bar.xMin * colStep - barPad;
      const rightPx = bar.xMax * colStep + barPad;
      const width = Math.max(36, rightPx - leftPx);
      const cx = 0.5 * (leftPx + rightPx);
      nodeCenterX.set(v, cx);

      const classes = ['horvert-node'];
      if (v === hv.s || v === hv.t) {
        classes.push('st-endpoint');
      } else if (state.showOuterFace && outerSet.has(v)) {
        classes.push('outer-vertex');
      }

      const roleTag = v === hv.s ? ' (s)' : v === hv.t ? ' (t)' : '';
      elements.push({
        data: {
          id: `v${v}`,
          vertexId: v,
          label: `${v}${roleTag}`,
          barWidth: width,
        },
        position: { x: cx, y: posY },
        grabbable: false,
        classes: classes.join(' '),
      });
    }

    // Vertical edge segments aligned strictly to column x(e)
    for (const ec of hv.edgeCols.values()) {
      const edgeX = ec.x * colStep;
      const dxSource = edgeX - nodeCenterX.get(ec.u);
      const dxTarget = edgeX - nodeCenterX.get(ec.v);

      const classes = ['horvert-edge'];
      if (ec.u === hv.s && ec.v === hv.t) {
        classes.push('st-edge');
      } else if (state.showOuterFace && outerSet.has(ec.u) && outerSet.has(ec.v)) {
        classes.push('outer-edge');
      }

      elements.push({
        data: {
          id: `e${ec.id}`,
          source: `v${ec.u}`,
          target: `v${ec.v}`,
          u: ec.u,
          v: ec.v,
          col: ec.x,
          // u is lower (larger screen Y), so edge leaves TOP of u (-barHalfH)
          // and enters BOTTOM of v (+barHalfH)
          sourceEndpoint: `${dxSource.toFixed(2)}px ${-barHalfH}px`,
          targetEndpoint: `${dxTarget.toFixed(2)}px ${barHalfH}px`,
        },
        classes: classes.join(' '),
      });
    }

    cy.add(elements);
  }

  /**
   * Populates Cytoscape.js with the Chapter 7 Straight-Line Drawing.
   * Coordinates in [0, 1] x [0, sqrt(3)/2] are scaled smoothly to pixel space
   * with y inverted so the outer equilateral triangle sits upright.
   */
  function buildStraightLineElements(cy) {
    const G = state.embeddedGraph;
    const coords = state.straightCoords;
    const outerSet = new Set(state.planarityResult.outerFace);
    const n = G.numVertices;

    // Scale up canvas for larger graphs so dense inner triangles remain clear
    const scale = Math.max(620, Math.min(1800, 480 + n * 24));
    const nodeSize = n > 40 ? 18 : n > 18 ? 24 : 30;
    const fontSize = n > 40 ? 9 : n > 18 ? 11 : 12;

    const elements = [];

    G.forEachVertex((v) => {
      const p = coords.get(v);
      const classes = ['straight-node'];
      if (state.showOuterFace && outerSet.has(v)) {
        classes.push('outer-vertex');
      }
      elements.push({
        data: {
          id: `v${v}`,
          vertexId: v,
          label: String(v),
          nodeSize,
          fontSize,
        },
        position: {
          x: p.x * scale,
          y: (Math.sqrt(3) / 2 - p.y) * scale,
        },
        classes: classes.join(' '),
      });
    });

    G.forEachEdge((e) => {
      const u = G.source[e];
      const v = G.target[e];
      const classes = ['straight-edge'];
      if (state.showOuterFace && outerSet.has(u) && outerSet.has(v)) {
        classes.push('outer-edge');
      }
      elements.push({
        data: {
          id: `e${e}`,
          source: `v${u}`,
          target: `v${v}`,
          u,
          v,
        },
        classes: classes.join(' '),
      });
    });

    cy.add(elements);
  }

  function updateCanvasLegend() {
    if (!state.planarityResult || !state.planarityResult.isMaximalPlanar) {
      dom.canvasLegend.textContent = `${state.currentSourceLabel} — Not maximal planar (click nodes/edges to inspect)`;
      return;
    }
    if (state.mode === 'horvert') {
      const hv = state.horvertResult;
      dom.canvasLegend.textContent =
        `${state.currentSourceLabel}  |  Horvert (st-DFS: s=${hv.s} → t=${hv.t}, grid ${hv.width}×${hv.height})  |  Click any bar or edge to inspect`;
    } else {
      const of = state.planarityResult.outerFace;
      dom.canvasLegend.textContent =
        `${state.currentSourceLabel}  |  Chapter 7 Straight-Line Drawing (outer face {${of.join(', ')}})  |  Click any node to inspect`;
    }
  }

  function updateStatusAndMetrics() {
    const res = state.planarityResult;
    const n = state.inputN;
    const m = state.inputEdges.length;

    dom.metricV.textContent = String(n);
    dom.metricE.textContent = `${m} (3n−6=${3 * n - 6})`;
    dom.metricTime.textContent = `${state.computeMs.toFixed(2)} ms`;

    if (res && res.isMaximalPlanar) {
      dom.statusBadge.className = 'status-badge ok';
      dom.statusBadge.innerHTML =
        `<strong>MAXIMAL PLANAR (Ch. 6 Passed)</strong>Embedded &amp; verified in linear time O(|V|).`;
      const { faces } = extractFaces(state.embeddedGraph);
      dom.metricF.textContent = `${faces.length} (2n−4)`;
      dom.metricOuter.textContent = `{${res.outerFace.join(', ')}}`;
      dom.metricGrid.textContent = state.horvertResult
        ? `${state.horvertResult.width} × ${state.horvertResult.height}`
        : '—';
    } else {
      dom.statusBadge.className = 'status-badge fail';
      const testLabel = res && res.failedTest ? `Failed Ch. 6 Test ${res.failedTest}` : 'Not Maximal Planar';
      dom.statusBadge.innerHTML = `<strong>NOT MAXIMAL PLANAR (${testLabel})</strong>${escapeHtml(res ? res.reason : '')}`;
      dom.metricF.textContent = '—';
      dom.metricOuter.textContent = '—';
      dom.metricGrid.textContent = '—';
    }
  }

  function updateInspector() {
    const res = state.planarityResult;
    if (!res || !res.isMaximalPlanar) {
      dom.inspectorBody.textContent =
        `Chapter 6 Maximal Planarity Test aborted:\n  ${res ? res.reason : 'No graph loaded.'}\n\n` +
        `Input graph: ${state.currentSourceLabel} (|V| = ${state.inputN}, |E| = ${state.inputEdges.length})`;
      return;
    }

    if (state.activeTab === 'ascii') {
      const hv = state.horvertResult;
      dom.inspectorBody.textContent =
        `Horvert planar representation (st-DFS: s = ${hv.s}, t = ${hv.t}, grid = ${hv.width} cols × ${hv.height} levels):\n\n` +
        hv.ascii;
    } else if (state.activeTab === 'embedding') {
      const G = state.embeddedGraph;
      const hv = state.horvertResult;
      const lines = [
        `Chapter 5 Counter-Clockwise Combinatorial Embedding INC[v] (outer face = {${res.outerFace.join(', ')}}):`,
        '',
      ];
      G.forEachVertex((v) => {
        const nbrs = G.getAdjacentNodes(v);
        const st = hv.stNum.get(v);
        const p = state.straightCoords.get(v);
        lines.push(
          `  v = ${String(v).padStart(3, ' ')}  |  st = ${String(st).padStart(3, ' ')}  |  deg = ${String(nbrs.length).padStart(2, ' ')}  |  INC[${v}] = [${nbrs.join(', ')}]  |  SL = (${p.x.toFixed(4)}, ${p.y.toFixed(4)})`
        );
      });
      lines.push('');
      lines.push(`st-DFS ordering (s -> ... -> t): [${hv.stOrder.join(' -> ')}]`);
      dom.inspectorBody.textContent = lines.join('\n');
    } else if (state.activeTab === 'reductions') {
      const log = res.reductionLog;
      const lines = [
        `Chapter 5 / Chapter 7 Reduction Sequence (PHASE_I: ${log.length} reductions to K4, outer face {${res.outerFace.join(', ')}} protected):`,
        '',
      ];
      if (log.length === 0) {
        lines.push('  (Graph is already K4 — 0 reductions required.)');
      } else {
        log.forEach((step, idx) => {
          lines.push(`  Step ${String(idx + 1).padStart(3, ' ')}: reduce vertex ${String(step.v).padStart(3, ' ')}  (degree k = ${step.k})`);
        });
      }
      dom.inspectorBody.textContent = lines.join('\n');
    }
  }

  // Zero-dependency JavaScript syntax highlighter for the built-in code viewer
  const JS_KEYWORDS = new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'constructor',
    'continue', 'default', 'delete', 'do', 'else', 'export', 'extends', 'finally',
    'for', 'from', 'function', 'get', 'if', 'import', 'in', 'instanceof', 'let',
    'new', 'of', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw',
    'try', 'typeof', 'var', 'void', 'while', 'yield',
  ]);
  const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
  const JS_BUILTINS = new Set([
    'Array', 'Blob', 'Boolean', 'Error', 'FileReader', 'Float64Array', 'Int8Array',
    'Int32Array', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Promise', 'RegExp',
    'Set', 'String', 'Uint8Array', 'URL', 'console', 'cytoscape', 'document',
    'globalThis', 'performance', 'window',
  ]);
  const REGEX_PREV_KEYWORDS = new Set([
    'return', 'throw', 'case', 'typeof', 'void', 'delete', 'in', 'of', 'else', 'do',
  ]);

  /**
   * Tokenizes JavaScript source into an array of { type, value } tokens in a
   * single pass (handles comments, JSDoc, strings, template literals, regexes,
   * numbers, keywords, built-ins, and function identifiers).
   */
  function tokenizeJS(code) {
    const tokens = [];
    const len = code.length;
    let i = 0;
    let prevSigType = 'punct';
    let prevSigVal = '(';

    const canStartRegex = () => {
      if (prevSigType === 'keyword' && REGEX_PREV_KEYWORDS.has(prevSigVal)) return true;
      if (prevSigType === 'operator') return true;
      if (prevSigType === 'punct') return '([{,;:?=!&|+-*%^~'.includes(prevSigVal);
      return false;
    };

    const push = (type, value) => {
      tokens.push({ type, value });
      if (type !== 'ws' && type !== 'comment') {
        prevSigType = type;
        prevSigVal = value;
      }
    };

    while (i < len) {
      const ch = code[i];

      // Whitespace
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        const start = i;
        while (i < len && (code[i] === ' ' || code[i] === '\t' || code[i] === '\r' || code[i] === '\n')) i++;
        push('ws', code.slice(start, i));
        continue;
      }

      // Single-line comment
      if (ch === '/' && code[i + 1] === '/') {
        const start = i;
        while (i < len && code[i] !== '\n') i++;
        push('comment', code.slice(start, i));
        continue;
      }

      // Multi-line / JSDoc comment
      if (ch === '/' && code[i + 1] === '*') {
        const start = i;
        i += 2;
        while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++;
        if (i < len) i += 2;
        push('comment', code.slice(start, i));
        continue;
      }

      // Regex literal
      if (ch === '/' && canStartRegex()) {
        const start = i;
        i++;
        let inClass = false;
        let valid = false;
        while (i < len && code[i] !== '\n') {
          if (code[i] === '\\') {
            i += 2;
            continue;
          }
          if (code[i] === '[') inClass = true;
          else if (code[i] === ']') inClass = false;
          else if (code[i] === '/' && !inClass) {
            i++;
            while (i < len && /[a-z]/i.test(code[i])) i++;
            valid = true;
            break;
          }
          i++;
        }
        if (valid) {
          push('regex', code.slice(start, i));
          continue;
        }
        i = start;
      }

      // String & template literals
      if (ch === '\'' || ch === '"' || ch === '`') {
        const quote = ch;
        const start = i++;
        while (i < len) {
          if (code[i] === '\\') {
            i += 2;
            continue;
          }
          if (code[i] === quote) {
            i++;
            break;
          }
          if (quote !== '`' && code[i] === '\n') break;
          i++;
        }
        push('string', code.slice(start, i));
        continue;
      }

      // Numbers (hex, float, scientific)
      if ((ch >= '0' && ch <= '9') || (ch === '.' && code[i + 1] >= '0' && code[i + 1] <= '9')) {
        const start = i;
        if (ch === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
          i += 2;
          while (i < len && /[0-9a-fA-F_]/.test(code[i])) i++;
        } else {
          while (i < len && /[0-9_]/.test(code[i])) i++;
          if (code[i] === '.' && /[0-9]/.test(code[i + 1] || '')) {
            i++;
            while (i < len && /[0-9_]/.test(code[i])) i++;
          }
          if (code[i] === 'e' || code[i] === 'E') {
            i++;
            if (code[i] === '+' || code[i] === '-') i++;
            while (i < len && /[0-9_]/.test(code[i])) i++;
          }
        }
        push('number', code.slice(start, i));
        continue;
      }

      // Identifiers, keywords, built-ins, function calls
      if (/[a-zA-Z_$]/.test(ch)) {
        const start = i;
        while (i < len && /[a-zA-Z0-9_$]/.test(code[i])) i++;
        const word = code.slice(start, i);
        if (JS_KEYWORDS.has(word)) {
          push('keyword', word);
        } else if (JS_LITERALS.has(word)) {
          push('literal', word);
        } else if (JS_BUILTINS.has(word)) {
          push('builtin', word);
        } else {
          // Look ahead past spaces for '(' to recognize function calls / declarations
          let j = i;
          while (j < len && (code[j] === ' ' || code[j] === '\t')) j++;
          push(code[j] === '(' ? 'function' : 'ident', word);
        }
        continue;
      }

      // Multi-char operators
      const three = code.slice(i, i + 3);
      if (three === '===' || three === '!==' || three === '>>>' || three === '...') {
        push('operator', three);
        i += 3;
        continue;
      }
      const two = code.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '=>', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '<<', '>>', '??'].includes(two)) {
        push('operator', two);
        i += 2;
        continue;
      }

      // Single-char punctuation / operator
      push('punct', ch);
      i++;
    }

    return tokens;
  }

  /**
   * Renders JavaScript source as line-numbered, syntax-highlighted HTML with
   * non-selectable line gutters so copying selects clean code only.
   */
  function highlightJSWithLineNumbers(code) {
    const tokens = tokenizeJS(code);
    const linesHtml = [''];

    const appendChunk = (type, text) => {
      const escaped = escapeHtml(text);
      let html = escaped;
      if (type === 'comment') {
        // Highlight JSDoc tags (@file, @param, @returns, etc.) inside comments
        const withTags = escaped.replace(
          /(@[a-zA-Z]+)/g,
          '<span class="tok-jsdoc-tag">$1</span>'
        );
        html = `<span class="tok-comment">${withTags}</span>`;
      } else if (
        type === 'keyword' ||
        type === 'literal' ||
        type === 'builtin' ||
        type === 'string' ||
        type === 'number' ||
        type === 'function' ||
        type === 'regex' ||
        type === 'operator'
      ) {
        html = `<span class="tok-${type}">${escaped}</span>`;
      }
      linesHtml[linesHtml.length - 1] += html;
    };

    for (let t = 0; t < tokens.length; t++) {
      const { type, value } = tokens[t];
      if (!value.includes('\n')) {
        appendChunk(type, value);
      } else {
        const parts = value.split('\n');
        for (let p = 0; p < parts.length; p++) {
          if (parts[p].length > 0) appendChunk(type, parts[p]);
          if (p < parts.length - 1) linesHtml.push('');
        }
      }
    }

    return linesHtml
      .map(
        (lineHtml, idx) =>
          `<span class="code-line"><span class="code-ln">${idx + 1}</span>${lineHtml}</span>`
      )
      .join('');
  }

  let lastViewedRawCode = '';

  /**
   * Opens a source file (.js) inside the modal viewer with zero-dependency
   * JavaScript syntax highlighting and line numbers.
   */
  async function openCodeViewer(filePath, title) {
    dom.modalTitle.textContent = `${filePath} — ${title}`;
    dom.modalRawLink.href = filePath;
    dom.modalCode.textContent = 'Loading source...';
    lastViewedRawCode = '';
    dom.modalBackdrop.classList.remove('hidden');

    try {
      const resp = await fetch(filePath);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const code = await resp.text();
      lastViewedRawCode = code;
      dom.modalCode.innerHTML = highlightJSWithLineNumbers(code);
    } catch (_err) {
      dom.modalCode.textContent =
        `Could not fetch "${filePath}" inline (this happens if opened over file:// due to browser CORS).\n` +
        `Click "Open Raw File" above, or serve the folder with: python3 -m http.server 8000`;
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function setMode(newMode) {
    state.mode = newMode;
    dom.btnHorvert.classList.toggle('active', newMode === 'horvert');
    dom.btnStraight.classList.toggle('active', newMode === 'straight');
    renderCurrentMode();
  }

  function bindEvents() {
    dom.graphSelect.addEventListener('change', () => {
      loadGraphFromPath(dom.graphSelect.value);
    });

    dom.btnGenerate.addEventListener('click', generateRandomGraph);
    dom.randomNodes.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') generateRandomGraph();
    });

    dom.btnDownloadLeda.addEventListener('click', () => {
      const G = state.embeddedGraph || PlanarGraph.fromEdgeList(state.inputN, state.inputEdges);
      const leda = toLedaGraph(G);
      const blob = new Blob([leda], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maxplanar_n${state.inputN}.u`;
      a.click();
      URL.revokeObjectURL(url);
    });

    dom.btnHorvert.addEventListener('click', () => setMode('horvert'));
    dom.btnStraight.addEventListener('click', () => setMode('straight'));

    dom.chkOuterFace.addEventListener('change', () => {
      state.showOuterFace = dom.chkOuterFace.checked;
      renderCurrentMode();
    });

    dom.btnFit.addEventListener('click', () => {
      if (state.cy) state.cy.fit(undefined, 42);
    });

    dom.btnResetSelection.addEventListener('click', clearHighlights);

    dom.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        dom.tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        dom.inspector.classList.remove('collapsed');
        dom.btnToggleInspector.textContent = 'Hide';
        updateInspector();
      });
    });

    dom.btnToggleInspector.addEventListener('click', () => {
      const collapsed = dom.inspector.classList.toggle('collapsed');
      dom.btnToggleInspector.textContent = collapsed ? 'Show' : 'Hide';
    });

    dom.btnCopyInspector.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dom.inspectorBody.textContent);
        const orig = dom.btnCopyInspector.textContent;
        dom.btnCopyInspector.textContent = 'Copied!';
        setTimeout(() => {
          dom.btnCopyInspector.textContent = orig;
        }, 1200);
      } catch (_err) {
        // Ignore clipboard errors in non-secure contexts
      }
    });

    dom.fileUpload.addEventListener('change', (evt) => {
      const file = evt.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseLedaGraph(String(reader.result));
          state.randomMeta = null;
          dom.graphDesc.textContent = `Uploaded LEDA graph: ${file.name}`;
          runPipelineAndRender(parsed.n, parsed.edges, file.name);
        } catch (err) {
          alert(`Failed to parse LEDA graph "${file.name}": ${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    // Algorithm source viewer buttons
    document.querySelectorAll('[data-view-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openCodeViewer(btn.dataset.viewCode, btn.dataset.codeTitle || '');
      });
    });

    dom.btnCopyCode.addEventListener('click', async () => {
      if (!lastViewedRawCode) return;
      try {
        await navigator.clipboard.writeText(lastViewedRawCode);
        const orig = dom.btnCopyCode.textContent;
        dom.btnCopyCode.textContent = 'Copied!';
        setTimeout(() => {
          dom.btnCopyCode.textContent = orig;
        }, 1200);
      } catch (_err) {
        // Ignore clipboard errors in non-secure contexts
      }
    });

    dom.btnCloseModal.addEventListener('click', () => {
      dom.modalBackdrop.classList.add('hidden');
    });

    dom.modalBackdrop.addEventListener('click', (evt) => {
      if (evt.target === dom.modalBackdrop) {
        dom.modalBackdrop.classList.add('hidden');
      }
    });

    document.addEventListener('keydown', (evt) => {
      if (evt.key === 'Escape' && !dom.modalBackdrop.classList.contains('hidden')) {
        dom.modalBackdrop.classList.add('hidden');
      }
    });
  }

  // Expose debug handle for automated browser tests
  global.__MPG_APP__ = {
    state,
    setMode,
    loadGraphFromPath,
    generateRandomGraph,
    runPipelineAndRender,
  };

  document.addEventListener('DOMContentLoaded', async () => {
    cacheDom();
    initCytoscape();
    bindEvents();
    await loadGraphManifest();
  });
})(typeof window !== 'undefined' ? window : globalThis);
