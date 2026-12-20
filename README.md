# Floorplan Engine

Open index.html locally. Choose a synthetic fault, endpoints and a routing mode. Run `node test.js` to reproduce the graph checks. No installation or network access is required.

## Reading the plan

The six synthetic rooms are non-overlapping axis-aligned rectangles in drawing units. Doors are points with a boolean step flag. A point must touch exactly two room edges away from corners. Coordinates must match exactly. The first door at a location wins. Coral rings mark rejected points. Coral rooms are unreachable from the selected start even with steps allowed. Amber rooms require steps.

Each accepted door adds an undirected edge. Breadth-first search minimizes crossings. Step-free mode drops flagged edges before searching. Lines connect room centers through door points for visualization only.

| Studio to Lab | All doors | Step-free |
| --- | --- | --- |
| Baseline | 2 | 4 |
| Disconnected | No route | No route |
| Duplicate | 2, one rejection | 4 |
| Steps only | 2 | No route |
| Misaligned | 4, one rejection | 4 |

## Limits and IFC roadmap

The fixture assumes valid rectangles and unique room names. Overlap, wall thickness, tolerances, slope, width and physical clearance are outside this version. Results cannot establish accessibility compliance.

1. Normalize IFC units and local placements by storey. Retain source IDs for each IfcSpace.
2. Resolve IfcDoor openings and space boundaries into candidate edges. Report missing or ambiguous relationships separately.
3. Add polygon boundaries and tolerance tests. Preserve unknown thresholds as unknown and exclude them from verified step-free routes.
4. Compare extracted adjacency and routes against hand-reviewed multi-storey fixtures before enabling vertical connections.

## Browser regression

Run from the repository root with the browser channel specified in browser-test.js installed.

```sh
npm install --prefix .qa --no-save --ignore-scripts playwright-core
NODE_PATH="$PWD/.qa/node_modules" node browser-test.js
```

The test uses touch emulation at 320 and 390 pixels and mouse input at 768 and 1440 pixels. It checks both routing modes for every fixture, horizontal overflow, route visibility, endpoint swapping and zero-length routes. Physical devices require separate checks.
