# 100 floors: rooms, lifts and bridges

Open [campus.html](campus.html). `?role=desk`, `?role=field` and `?role=staff` open one job each. `staff` looks up rooms without closure controls. Choose From or To, search for a code such as C48-M1 and select a result. Enter selects the first match. Cancel returns to the endpoint button. The floor picker follows the route. Expand Floor-by-floor directions for individual segments.

The separate synthetic graph covers A01–A20, B01–B32 and C01–C48. Each 1,800 m² floor has a 2 × 9 grid of 10 m squares including six meeting rooms. Prefix lookup returns up to eight visible matches. A floor index limits rendering to 18 cells. Adjacent cells share a modeled door. Two lifts and stairs connect consecutive levels. Bridges link A–B and B–C on floor 01.

Try A01-Z4 to C48-M1. Closing West lift adds 16 graph edges. Closing both lifts removes the step-free route. Allowing stairs restores connectivity. These closures are local simulations across all towers. Step-free excludes stair edges only. This graph applies no door widths, lift schedules or capacity.

Run `node campus-test.js` for graph invariants, closures and 1,000 searches plus 1,000 routes. It reports local timings without rendering. With `playwright-core` and Chrome installed, run `node campus-browser-test.js` for five viewport sizes. The checks cover visible bounds, hit testing, zero page scroll, keyboard focus and a reduced-height search window. The closure timing includes automation overhead through the DOM assertion.

## Multi-building quality checks

Before routing, the synthetic campus validates each floor's grid and zone index, every directed adjacency, the designated stair and lift shafts, and the two level-01 bridge pairs. Run `node campus-test.js` to check seven malformed fixtures plus 200 routes from all floors to the top floors of the other towers, each with bridges open and closed. These rules describe this specific campus layout.

## Closure priorities

Expand Largest disruption in the campus desk or field view. Each scenario compares the selected start against every other zone with the same step setting and all links open. Scenarios rank first by lost destinations, then destinations requiring longer routes, then total additional edges across remaining routes. Selecting a scenario previews its effect on the selected trip. Counts describe synthetic network access only. They do not estimate incident likelihood, occupant exposure or evacuation safety.

## Reopening a route

In the campus demo, keep the default trip and Step-free only enabled. Select Both lifts, then West lift, then All open. Reopening the east lift restores the trip at 82 edges. Reopening the west lift shortens it to 66. The comparison separates newly reachable destinations from already reachable destinations with shorter paths. It clears on a change of endpoints, step setting or unrelated closure. These are simulated graph changes, not live equipment status or travel times.

## Why a campus trip is blocked

When no route exists, the status shows the simulated closure and which reopening would restore the trip. Each option is checked by rerunning the search with the same step preference and endpoints. Removing any reopening from an option would leave the trip blocked. The preview never changes the selected closure. Edge counts measure graph transitions, not time or physical distance.
