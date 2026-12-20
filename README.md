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
