# Maximal Planar Graphs — Linear-Time Embedding, Drawing & Horvert Explorer

An interactive, zero-build, purely client-side browser application built with **Cytoscape.js** implementing the linear-time maximal planar graph algorithms from Hermann Stamm-Wilbrandt's 1993 technical report [IAI-TR-93-10.ps.pdf](IAI-TR-93-10.ps.pdf) (*"A simple linear time algorithm for embedding maximal planar graphs"*, Institut für Informatik III, Universität Bonn), together with linear-time **st-DFS** and **Horvert** planar visibility representations (as introduced in [Hermann-SW/programming_in_propositional_logic](https://github.com/Hermann-SW/programming_in_propositional_logic/blob/main/README.md)).

- Initial project prompt: [prompt.txt](prompt.txt)
- Technical report: [IAI-TR-93-10.ps.pdf](IAI-TR-93-10.ps.pdf) ([PDF.js-compatible re-encoded copy](IAI-TR-93-10.fixed.pdf))
- [execute in your browser](https://stamm-wilbrandt.de/maximal_planar_graphs/)

---

## Graphical User Interface

![Maximal Planar Graphs GUI showing K6m3e.u straight-line drawing and Horvert ASCII representation](docs/gui_screenshot.png)

The browser interface consists of three main areas:

1. **Top Bar** — Direct links to the original 1993 technical report (`IAI-TR-93-10.ps.pdf`), the Ghostscript PDF.js-compatible copy (`IAI-TR-93-10.fixed.pdf`), and the Horvert reference repository.
2. **Left Control Sidebar**:
   - **Initial Prompt Link** — Opens [prompt.txt](prompt.txt) as a raw text file.
   - **Drawing Representation** — Toggle between **Straight-Line (Ch. 7)** *(default)* and **Horvert (st-DFS)**, with a checkbox to highlight the outer face `{o1, o2, o3}`.
   - **Graph Selection (`./graphs/`)** — Select any bundled LEDA `.u` graph (`graphs/K6m3e.u` is selected by default; includes `K4.u`, `K5me.u`, `K6m3e.u`, `M10.u`, and the non-planar `M6.nonplanar.u`), upload your own LEDA `.u`/`.gw` file, or export the active graph as `.u`.
   - **Random Maximal Planar Graph (Ch. 8)** — Enter any node count $n \ge 4$ and generate a random maximal planar graph in $O(n)$ time.
   - **Maximal Planarity Test (Ch. 6)** — Live pass/fail badge (showing the exact failing Chapter 6 test for non-maximal-planar graphs such as `M6.nonplanar.u`) alongside graph metrics (`|V|`, `|E|`, `|F|`, outer face, Horvert grid `W × H`, and runtime).
   - **Algorithm Sources & Report** — Direct raw file links and **View** buttons that open each commented `.js` implementation in a built-in, zero-dependency JavaScript syntax-highlighted code viewer with line numbers and a **Copy Code** button.
3. **Interactive Cytoscape.js Canvas & Inspector Drawer**:
   - **Straight-Line Mode** displays the Chapter 7 equilateral-triangle straight-line drawing (no edge crossings, outer face highlighted in amber).
   - **Horvert Mode** displays vertices as horizontal bars ordered by st-DFS level `L1 (s) … Ln (t)` and edges as strictly vertical segments aligned to columns `1 … W`.
   - Clicking any vertex, bar, or edge highlights its closed neighborhood and shows its degree, counter-clockwise `INC[v]` adjacency order, and coordinates/column in the stage bar.
   - The collapsible bottom drawer provides three tabs: **Horvert ASCII** (Unicode box-drawing layout matching `--horvert`), **Embedding `INC[v]` & st-DFS**, and **Reduction Log (Ch. 5/7)**.

---

## Implemented Algorithms

All algorithms run in **$O(|V|)$ linear time and space** and are implemented in well-commented, standalone JavaScript modules under `js/`:

| Module | Reference | Summary |
|---|---|---|
| [`js/graph.js`](js/graph.js) | **Chapter 3** | $O(1)$ `PlanarGraph` with doubly linked vertex, edge, and half-edge CCW incidence lists `INC[v]` preserving IDs across removal/reinsertion; `VertexSet` (Lemma 3.1); 5-bounded `Compaction` supporting $O(1)$ edge queries (Lemma 3.2, Corollary 3.3); `Urn` (Lemma 3.4); LEDA `.u`/`.gw` parser & serializer. |
| [`js/embedding.js`](js/embedding.js) | **Chapters 4, 5 & 6** | **Combinatorial Maximal Planar Embedding**: `PHASE_I` reduces $G$ to $K_4$ via degree 3/4/5 reductions while maintaining `REDUCIBLE` locally in $O(1)$ per step; `PHASE_II` embeds $K_4$ counter-clockwise; `PHASE_III` performs inverse reductions in reverse order using `COMPACT`. **Maximal Planarity Test**: integrates all Chapter 6 tests — `1a` ($|E| = 3|V|-6$), `1b` (`SIMPLE_GRAPH` two-pass bucket sort for self-loops & parallel edges), `2a`, `2b`, `2c`, `3a`, `4a`, and `5a`. |
| [`js/straightLine.js`](js/straightLine.js) | **Chapter 7** | **Straight-Line Drawing** (Read's technique integrated into `PHASE_I`–`PHASE_III`): fixes and protects an outer triangular face `{o1, o2, o3}` (Lemma 7.1), embeds $K_4$ on the unit equilateral triangle, and places each reinserted vertex during `PHASE_III` at the triangle centroid (degree 3), removed-diagonal midpoint (degree 4), or the centroid of the permissible visibility kernel clipped inside the middle triangle (degree 5). |
| [`js/horvert.js`](js/horvert.js) | **st-DFS & Horvert** | **Linear-Time st-DFS** (iterative two-pass DFS + lowpoint + signed doubly linked list) computing an $st$-numbering with $s$ and $t$ on the outer face, followed by face extraction and longest-path topological numbering $\alpha(\text{left}(e))$ on the split dual DAG $G^*$ (Rosenstiehl & Tarjan 1986) to produce a compact $(W \le 2n-4) \times n$ horizontal-vertex / vertical-edge visibility representation and ASCII diagram. |
| [`js/randomGraph.js`](js/randomGraph.js) | **Chapter 8** | **`Random_maximal_planar_graph(n)`**: starts from an embedded $K_4$ and performs $n - 4$ randomized degree 3/4/5 inverse reductions using an `Urn` of active edges in $O(n)$ amortized time and space. |
| [`js/app.js`](js/app.js) | **UI & Cytoscape.js** | Cytoscape.js rendering for Straight-Line, Horvert (with exact `source-endpoint`/`target-endpoint` vertical edges), and non-planar fallback graphs, plus the zero-dependency JS syntax highlighter for the in-app code viewer. |

---

## Deploying to a Web Server on the Internet

The application is **100% static HTML/CSS/JavaScript** with Cytoscape.js vendored locally (`lib/cytoscape.min.js`) — no Node.js runtime, backend server, or external CDN is required. It works directly on Apache, Nginx, Caddy, GitHub Pages, or any static web host.

### 1. Required files (must be copied preserving directory structure)

| Path | Purpose |
|---|---|
| `index.html` | Application entry point |
| `css/style.css` | Application and syntax-highlighter styles |
| `lib/cytoscape.min.js` | Locally vendored Cytoscape.js (v3.30.4) |
| `js/graph.js` | Chapter 3 data structures & LEDA parser |
| `js/embedding.js` | Chapters 5 & 6 combinatorial embedding & maximal planarity test |
| `js/straightLine.js` | Chapter 7 straight-line drawing |
| `js/horvert.js` | st-DFS & Horvert planar visibility layout |
| `js/randomGraph.js` | Chapter 8 random maximal planar graph generator |
| `js/graphsCatalog.js` | Graph catalog & offline fallback |
| `js/app.js` | Cytoscape.js controller, UI & code viewer |
| `graphs/manifest.json` | Graph dropdown manifest (sets `graphs/K6m3e.u` default) |
| `graphs/*.u` | Sample LEDA graphs (`K4.u`, `K5me.u`, `K6m3e.u`, `M10.u`, `M6.nonplanar.u`) |

### 2. Linked document files (recommended so all UI links work without 404)

| Path | Purpose |
|---|---|
| `IAI-TR-93-10.ps.pdf` | Original 1993 technical report linked in top bar & sidebar |
| `IAI-TR-93-10.fixed.pdf` | PDF.js-compatible technical report linked in top bar |
| `prompt.txt` | Initial Antigravity prompt linked above Drawing Representation |

### 3. Not required on the web server (repository / development only)

- `README.md` and `docs/gui_screenshot.png` (GitHub documentation only)
- `tests/` (only needed if you also want to host `tests/test_algorithms.html` publicly; `tests/run_tests.js` is for CLI testing with `gjs`)

### Example deployment command (`rsync`)

```bash
rsync -avz \
  index.html prompt.txt IAI-TR-93-10.ps.pdf IAI-TR-93-10.fixed.pdf \
  css js lib graphs \
  user@your-server:/var/www/html/maximal_planar_graphs/
```

*(For **GitHub Pages**, simply enable Pages on the `main` branch root — `index.html` will be served automatically with all relative links working out of the box.)*

---

## Running Locally & Testing

Start a local static server from the repository root:

```bash
python3 -m http.server 8000
```

Then open:

- Application: `http://localhost:8000/`
- Browser test suite: `http://localhost:8000/tests/test_algorithms.html`

Or run the headless CLI test suite via GNOME JavaScript (`gjs`):

```bash
gjs tests/run_tests.js
```

The test suite verifies all bundled `./graphs/*.u` files, Chapter 6 rejection cases ($K_5$, self-loops, parallel edges, $K_{3,3}+3$, `M6.nonplanar.u`), high-degree ("large", $\deg \ge 18$) vertices, and 57 random maximal planar graphs ($n = 4 \dots 100$) for triangular embeddings, 0-crossing straight-line drawings, and Horvert visibility invariants.
