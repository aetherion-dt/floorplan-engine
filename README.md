# Floorplan Engine

**Why does a connected room become unreachable?** Floorplan Engine helps indoor routing developers and floor plan designers trace a detour or a failed route. It turns a synthetic vector floor plan into a room adjacency graph. It compares the shortest path by door count with a filtered route, showing where a door, a turn or an obstacle changes the answer.

![A four-door route from Studio through Lobby, Lounge and Atrium to Lab bypasses the tight turn in Gallery.](docs/images/detour.png)

**Reading the detour.** The dotted ring marks a turn in Gallery with 1300 mm available. Requiring 1500 mm rules out that turn. The mint line shows the remaining path, which adds two door crossings. Gallery itself is still reachable.

## Public IFC design example

Open the [Schependomlaan replay](ifc.html) and expand **Compare destinations**. From bedroom 3.06, six of seven destinations meet an 850 mm requirement with no assumed error. Select any destination to inspect the doors without changing the width or error settings. These are design dimensions, not surveyed clearances. See [source, license and limitations](ifc-notes.md).

### Full IFC graph

The [extracted JSON](ifc-graph.json) covers all 100 IfcSpace records in the pinned export. STEP IDs distinguish duplicate room codes. Of 205 doors, 21 have boundaries for two distinct spaces. The remaining 184 stay in `unresolved` and create no links. Only 26 spaces touch a confirmed link. Missing relationships do not establish physical isolation. Widths are nominal IfcDoor OverallWidth values in mm.

Reproduce with the pinned file referenced by `source.url` in the JSON. The CLI verifies its checksum before parsing. This reader targets that export only.

```sh
node ifc-record.js model.ifc > reproduced.json
cmp reproduced.json ifc-graph.json
NODE_PATH="$PWD/.qa/node_modules" node ifc-test.js model.ifc
```

## Quick start

1. Open [index.html](index.html) in a browser. The demo runs locally without installation, a server or network access.
2. Keep **Baseline**, **Studio** and **Lab** selected. Clear **Step-free only** to see the two-crossing route through Gallery.
3. To reproduce the screenshot, set **Min width** to 850 mm, **Max slope** to 8%, **Turn Ø** to 1500 mm and **Obstacle** to **Off**.
4. Change only **Obstacle** to **Lounge**. The route disappears. Switch **Turn Ø** to 1300 mm to reopen the Gallery route.

All dimensions are synthetic inputs. The demo explores routing constraints and cannot establish accessibility compliance.

## Desktop and mobile views

**Visitor** uses the baseline plan. Select Studio to Lab and leave the limits off. Switch between Steps allowed (two crossings) and Step-free (four) to redraw the route. Select the Lounge obstacle to see why the step-free route disappears. Return the obstacle to Off to restore it.

**Admin** opens a separate misaligned-door sample. Move D02 from (392, 95) to (380, 95). The solid fault ring becomes a dashed original-position marker and the route drops from four crossings to two. Undo restores the original door and route. The preview resets on reload.

[Visitor on mobile](docs/images/visitor-mobile.png) · [Admin before correction](docs/images/admin-before.png) · [Admin after correction](docs/images/admin-after.png)

**Inspector** retains the fault scenarios and width experiment. These local views share no live building data. View switching provides no authentication or permission controls.

## Direct role previews

Append a query to `index.html` in a browser. The default URL keeps the inspector. These synthetic client-side views simulate different tasks. Anyone with the files can change the URL or inspect all fixture data. There is no access control or live integration.

| Query | Local workflow |
| --- | --- |
| `?role=desk` | Compare D02 before and after alignment. Review four illustrative rounds of open faults. |
| `?role=field` | Preview a single alignment, then cancel to restore the original point. |
| `?role=owner` | Read the same fixed history and outstanding issue. Local edits never update these rounds. |
| `?role=staff` | Save endpoints and step preference in this browser. Reload to restore where local storage is available. |
| `?role=guest` | Open the step-free Lobby to Lab directions directly without sign-in or installation. The local files must already be accessible. |

With the browser regression dependencies installed, run `NODE_PATH="$PWD/.qa/node_modules" node role-test.js` to check all five direct entries at 390, 820 and 1440 pixels.

## Campus routing load fixture

Open [Campus routes](campus.html) or follow the campus link from Inspector, Desk, Field or Staff. Append `?role=staff` for room lookup without closure controls. Choose From or To, search for a code such as C48-M1 and select a result. Enter selects the first match. Cancel returns to the endpoint button. The floor picker follows the route. Expand Floor-by-floor directions for individual segments.

The separate synthetic graph covers A01–A20, B01–B32 and C01–C48. Each 1,800 m² floor has a 2 × 9 grid of 10 m squares including six meeting rooms. Prefix lookup returns up to eight visible matches. A floor index limits rendering to 18 cells. Adjacent cells share a modeled door. Two lifts and stairs connect consecutive levels. Bridges link A–B and B–C on floor 01.

Try A01-Z4 to C48-M1. Closing West lift adds 16 graph edges. Closing both lifts removes the step-free route. Allowing stairs restores connectivity. These closures are local simulations across all towers. Step-free excludes stair edges only. This graph does not apply the small plan's clearance model, lift schedules or capacity. The grid and inspection history are independent fixtures.

Run `node campus-test.js` for graph invariants, closures and 1,000 searches plus 1,000 routes. It reports local timings without rendering. With browser dependencies installed, run `NODE_PATH="$PWD/.qa/node_modules" node campus-browser-test.js` for five viewport sizes. The checks cover visible bounds, hit testing, zero page scroll, keyboard focus and a reduced-height search window. The closure timing includes automation overhead through the DOM assertion.

## Reading the plan

For the first table, set width, slope, turn and obstacle to **Off**. Toggle **Step-free only** to compare the two columns.

The six synthetic rooms are non-overlapping axis-aligned rectangles in drawing units. Doors are points with a boolean step flag. A point must touch exactly two room edges away from corners. Coordinates must match exactly. The first door at a location wins. Coral rings mark rejected points. Coral rooms have no connection to the start even with all filters off. Amber rooms are reachable only if filters are relaxed. Gold crosses mark excluded connections.

Each accepted door adds an undirected edge. Breadth-first search minimizes crossings. Step-free mode drops flagged edges before searching. The center-to-door lines define the modeled travel segments.

| Studio to Lab | All doors | Step-free |
| --- | --- | --- |
| Baseline | 2 | 4 |
| Disconnected | No route | No route |
| Duplicate | 2, one rejection | 4 |
| Steps only | 2 | No route |
| Misaligned | 4, one rejection | 4 |

## Synthetic width and slope

Each door carries a synthetic minimum clear width in millimetres and an absolute approach grade in percent (100 × rise / run). Both apply in either direction. Studio–Gallery has 850 mm and 8%. Every other connection has 1000 mm and 4%. These values are inputs independent of the drawing scale.

Choose Baseline, Studio to Lab. Leave Turn Ø and Obstacle off and clear Step-free only. Change the selectors as follows.

| Minimum width (mm) | Maximum slope (%) | Expected crossings |
| --- | --- | --- |
| 850 | 8 | 2 via Gallery |
| 900 | 8 | 4 via Lobby, Lounge and Atrium |
| 850 | 6 | 4 via Lobby, Lounge and Atrium |
| 1000 | 4 | 4 via Lobby, Lounge and Atrium |
| 1050 | 8 | No route |
| 850 | 3 | No route |

The optional fifth argument to `analyze` accepts `{minWidthMm, maxSlopePct}`. Equality passes. Active filters reject missing or invalid measurements. Omit a field to disable its filter. Step-free mode independently excludes steps. The inspector lists measurement failures across the whole plan, including doors outside the chosen route.

## Turns and indoor obstacles

All inputs are synthetic. Start on Baseline from Studio to Lab with Step-free only unchecked, width 850 mm and slope 8%. Use Turn Ø to set the required turning diameter and Obstacle to place a block in Lounge.

| Turn Ø (mm) | Obstacle | Expected route |
| --- | --- | --- |
| 1300 | Off | 2 crossings through Gallery |
| 1500 | Off | 4 crossings via Lobby, Lounge and Atrium |
| 1500 | Lounge | No route. Gallery cannot accommodate the turn and the block cuts the Lounge exit. |
| 1300 | Lounge | 2 crossings through Gallery. Raising width to 900 mm or reducing slope to 6% cuts this route too. |

![The Lounge obstacle cuts the connection to Atrium while the Gallery turn remains excluded. Atrium and Lab are shaded amber.](docs/images/blocked.png)

**Why the detour fails.** The coral block intersects the segment from the Lounge center to the Atrium door. The gold cross marks that excluded connection. Amber distinguishes rooms cut off by the current filters from rooms missing a connection in the original graph.

The search tracks arrival doors. A non-collinear change of direction at an intermediate room center requires at least `minTurnMm` of available diameter. Gallery has 1300 mm and the other rooms have 1700 mm. Straight crossings and endpoints require no turn. A dotted ring marks a rejected turn encountered during search. The room can still be a destination.

With `obstaclesOn: true`, a coral rectangle blocks any center-to-door segment in its room that intersects or touches it. The test clips the segment against both rectangle axes. The rectangle uses drawing coordinates. No physical scale is inferred. The inspector reports exclusions across the plan and extra crossings relative to the same graph without filters. A blocked route means no modeled path satisfies the selected filters.

## Limits and IFC roadmap

Room overlap is checked using exact axis-aligned bounds. Wall thickness, tolerances, paths around obstacles inside a room, body clearance, swept turns and continuous slope profiles are outside this version. The current demo uses a single synthetic storey. IFC import is planned.

1. Normalize IFC units and local placements by storey. Retain source IDs for each IfcSpace.
2. Resolve IfcDoor openings and space boundaries into candidate edges. Report missing or ambiguous relationships separately.
3. Add polygon boundaries and tolerance tests. Preserve unknown thresholds as unknown and exclude them from verified step-free routes.
4. Compare extracted adjacency and routes against hand-reviewed multi-storey fixtures before enabling vertical connections.

### Finding a bottleneck

With the Lounge obstacle on, step-free mode off and slope set to 8%, choose 900 mm width and 1500 mm turn diameter. The Studio–Gallery door at (380, 95) is 50 mm short. The Gallery turn needs 200 mm more diameter.

When routing fails, **Minimum peak shortfall** is the smallest possible maximum deficit on any candidate path. Here it is 200 mm. Each listed deficit still matters. Ties favor fewer crossings. The diagnostic keeps steps, slope, obstacles and unknown measurements fixed. If no candidate remains, it shows no estimate. The actual routing limits never change.

### Comparing movement widths

Keep the Lounge obstacle on, step-free mode off and slope at 8%. Set Turn Ø to 1300 mm and Min width to 900 mm. Enter **850** in **Compare width (mm)**. Current shows no route and Trial passes through two doors. At 851 mm the trial misses the Gallery door clearance by 1 mm.

The trial accepts positive whole millimetres and changes only the minimum door width for a second search. The map and detailed inspector always show the current route. Peak gap includes turn diameter deficits. **Clear** removes the trial without changing any route settings.

## Plan validation

Before routing, the engine checks for nonblank, case-sensitive room names unique after trimming outer whitespace. Room and obstacle rectangles need finite numeric coordinates and positive dimensions that produce distinct finite bounds. Door coordinates must be finite numbers. Rooms may share walls or corners but cannot share positive area. A shared wall still needs a valid door for routing.

Select **Duplicate name**, **Overlap** or **Invalid coordinates** to see a rejected plan. The message uses one-based input positions. Select **Baseline** to resume. In contrast, **Duplicate door** and **Misaligned** reject individual doors while keeping the rest of the graph.

### Shared wall offsets

Open **Shared wall experiment** below the plan. This independent synthetic example uses 1 mm per drawing unit. The door stays at (1000, 500) while the east room moves along x. It does not change the main plan or its filters.

| East offset (mm) | Exact result |
| --- | --- |
| −5, −1, −0.1 | Positive overlap rejects the plan. The message gives the intersection origin, width and height. |
| 0 | One crossing |
| +0.1, +1, +5 | A gap leaves the door off the shared wall. No route exists. |

For a rejected door, the gap diagnostic looks for opposing walls on either side of the point along an axis, excluding corners. It describes nearby geometry without inferring which rooms should connect. Coordinates stay in drawing units. Sizes use drawing units unless the plan supplies a positive finite `mmPerUnit`. Formatting never changes the exact geometry checks or connects a gap.

Run `node wall-test.js` for both wall orientations at 1 and 10 mm per unit, including the zero-offset controls.

## Verification

Run `node validation-test.js` independently to check names, rectangle bounds, overlaps, wall and corner contact, and malformed door and obstacle geometry.

Run `node test.js` from the repository root. The [graph tests](test.js) check door validation, missing measurements, threshold equality, forward and reverse routes, and obstacle contact. In the contact test, moving the rectangle one drawing unit clear of the segment restores the four-crossing detour.

### Browser regression

Run from the repository root with the browser channel specified in [browser-test.js](browser-test.js) installed.

```sh
npm install --prefix .qa --no-save --ignore-scripts playwright-core
NODE_PATH="$PWD/.qa/node_modules" node browser-test.js
```

The test uses touch emulation at 320 and 390 pixels and mouse input at 768 and 1440 pixels. It checks both routing modes for every fixture, horizontal overflow, route visibility, turn and obstacle markers, combined filter failures, endpoint swapping and zero-length routes. Physical devices require separate checks.

### Geometry candidates

Run `python3 ifc-infer.py model.ifc` and `node ifc-infer-test.js` in the project directory. The [augmented graph](ifc-augmented.json) keeps 21 boundary-confirmed doors in `edges`, adds 50 candidates in `inferred` and leaves 134 in `unresolved`. The [audit](ifc-evidence.json) records each door by STEP ID. The original graph and route demo do not use these estimates.

For this pinned export only, the script transforms 94 footprint polylines and six swept profiles into their parent placement frames. At each eligible door it probes both sides perpendicular to the local x axis. The audit lists offsets in mm. The two hit arrays use negative and positive normal offsets respectively. At each side both center samples at 150 and 250 mm and at least two lateral samples must agree on one space. Conflicting samples or inconsistent known boundaries exclude a candidate.

Against existing links the same probes reproduced 19 pairs and abstained on two. This is an internal consistency check using the same model, not independent validation. Probes do not verify wall openings, obstructions or usable passage. Unsupported frames, height offsets and missing widths can prevent inference.

### Storey verification

Run `python3 ifc-infer.py model.ifc --test && node ifc-infer-test.js`. A proposed pair requires a single common IfcBuildingStorey from door containment and space aggregation. All three parent frames must match that storey's placement. Door-to-room local elevation differences above 150 mm are rejected as a model-specific screening rule. The audit records these checks in door, first room, second room order. Unknown or conflicting assignments cannot create an inferred link. This check does not model vertical circulation.

## Robot route comparison

Open **Compare robot routes** in Inspector. The synthetic profiles share the selected plan, endpoints and obstacle. Each applies its own width plus two side gaps, turning diameter, slope limit and step permissions. Unknown step flags exclude a door. A detour count measures extra door crossings over the unconstrained route.

For Studio to Lab on Baseline, Compact assumes steps are allowed and has a two-door primary route plus a four-door backup. Cart requires the four-door detour. Carrier needs 1020 mm and has a minimum peak deficit of 20 mm. The Lounge obstacle removes the backup and blocks Cart.

The backup excludes every primary door coordinate, including duplicate records. Rooms may be shared. A missing backup means no fully door-disjoint alternative for that primary route. These model checks do not validate actual robot maneuvering or hardware.

### Single-door closure check

In **Compare robot routes**, choose a primary door under a robot profile. The local simulation removes that door and any duplicates at the same coordinates. Other primary doors remain available. The result shows the shortest valid reroute and extra crossings, or distinguishes graph disconnection from a route excluded by the robot limits or active obstacle. Select All doors open to clear the simulated closure. Changing inspector inputs resets the comparison.

For Compact on Baseline, closing Studio → Gallery adds two crossings. Enable the Lounge obstacle and simulate the same closure again. The remaining graph is connected but the obstacle prevents the bypass.

### Multi-building quality checks

Before routing, the synthetic campus validates each floor's grid and zone index, every directed adjacency, the designated stair and lift shafts, and the two level-01 bridge pairs. Run `node campus-test.js` to check seven malformed fixtures plus 200 routes from all floors to the top floors of the other towers, each with bridges open and closed. These rules describe this specific campus layout.

### Closure priorities

Expand Largest disruption in the campus desk or field view. Each scenario compares the selected start against every other zone with the same step setting and all links open. Scenarios rank first by lost destinations, then destinations requiring longer routes, then total additional edges across remaining routes. Selecting a scenario previews its effect on the selected trip. Counts describe synthetic network access only. They do not estimate incident likelihood, occupant exposure or evacuation safety.

### Reopening a route

In the campus demo, keep the default trip and Step-free only enabled. Select Both lifts, then West lift, then All open. Reopening the east lift restores the trip at 82 edges. Reopening the west lift shortens it to 66. The comparison separates newly reachable destinations from already reachable destinations with shorter paths. It clears on a change of endpoints, step setting or unrelated closure. These are simulated graph changes, not live equipment status or travel times.

### Why a campus trip is blocked

When no route exists, the status shows the simulated closure and which reopening would restore the trip. Each option is checked by rerunning the search with the same step preference and endpoints. Removing any reopening from an option would leave the trip blocked. The preview never changes the selected closure. Edge counts measure graph transitions, not time or physical distance.
