# Floorplan Engine

**Who can reach which room on this floor plan, and which door has to change so that everybody can?**

Open the sample clinic: with a wheelchair there is no way from Reception to the toilet, because door 6 is 0.80 m wide. Press the button and see the way that a 0.90 m door would open. Then trace your own floor plan over a picture of it.

![A clinic plan with eight rooms. Two rooms are hatched because a wheelchair cannot reach them, and door 6 is marked. Beside the plan: the reason, a button that tries a 0.90 m door, and how many rooms each kind of traveller reaches.](docs/images/plan.png)

**한국어** — 평면도에서 누가 어느 방까지 갈 수 있는지, 어느 문을 넓혀야 하는지 보여 줍니다. 사진 위에 방과 문을 따라 그리면 내 도면으로도 됩니다. 설치 없이 `index.html`을 열면 되고, 도면은 브라우저 밖으로 나가지 않습니다.

**日本語** — 図面の上で、だれがどの部屋まで行けるか、どのドアを広げるべきかを示します。写真の上から部屋とドアをなぞれば、自分の図面でも使えます。インストールは不要で、`index.html` を開くだけです。図面がブラウザの外に送られることはありません。

## Start

Open [index.html](index.html) in a browser. There is nothing to install, no server and no network access.

Before changing the drawing, select **Door 6 · Compare widths** under the plan. The highlighted door opens a 9.6 m route at 0.90 m. Press **−1 cm** to see it disappear at 0.89 m. Use the slider arrows for 1 mm steps and Escape to return without an undo entry. The preview tests the first known narrow door on the suggested repair list up to the required width. Other barriers can still block the trip.

1. Press **Try it with 0.90 m**. The way appears; door 8 and door 9 still keep Storage out of reach.
2. Drag a door along its wall, or press it and type a width.
3. Choose who is going, or set your own width, turning circle and slope. The strip above the slider shows up to which width this trip works.
4. Press **Use my own plan**: trace a photo, a scan or a screenshot, draw on an empty sheet, or open a plan saved earlier.
5. **Link for visitors** makes a page with only the way and its turns. The plan travels inside the link.

<img src="docs/images/visitor.png" width="260" alt="The page a visitor gets on a phone: the plan with the way drawn in, 17.1 m, and four steps from Reception to Treatment 1.">

### Compare a doorway and a turn

Open [Six rooms](index.html?plan=six), select the cart robot and choose **Inspect doors and turns**. Tap a ring or focus a stop and press Enter. **Overview** returns to the full plan. In the clinic width trial, **Inspect original plan** checks the unchanged drawing.

The dashed line follows the shortest path before travel limits (11.3 m). The solid route meets the selected model limits (24.3 m). Door 2 has 850 mm against 900 mm required (800 mm body plus 50 mm on each side). Its slope also exceeds the preset. The Gallery has a 1,300 mm turning diameter against 1,500 mm required. A positive local margin does not clear other checks, including steps.

Sources: the synthetic geometry in `engine.js` (`sample`) and robot presets in `plans.js`. Widths come from the plan, not a survey. Missing door widths stay unknown. Missing turning diameters use the shorter room side as an unverified estimate. Circles illustrate size, not a swept path. In the furniture example, the engine estimates an 800 mm passage by testing clearance thresholds. The highlight identifies the room, not a surveyed pinch point. Run `python3 check.py lens` to reproduce these comparisons.

## What goes in, what comes out

| You give | You get |
| --- | --- |
| Rooms as rectangles, doors on their walls, furniture | Faults in the drawing: a door beside its wall, a door drawn twice, overlapping rooms, small gaps, missing numbers, equal names. Most have a one-press repair |
| Width, step or slope of each door; unknown stays unknown | The shortest way from door to door around the furniture, in metres |
| Who is going: width, turning circle, steepest slope, steps or not | Rooms within reach, what stops the others, and by how much |
| | The work in order: which door or cupboard to change first, and which rooms that opens |
| | What happens when one door on the way is closed |

**Save** writes one small JSON file in millimetres with the plan and the connections derived from it. Other programs can read or write it: [the plan file](plan-file.md), with [an example](clinic.json). `engine.js` also runs in Node: `const {analyze, inspect, repairPlan} = require('./engine.js')`.

In [Aetherion Wayfinding](https://github.com/aetherion-dt/wayfinding), choose **Open my plan** and select the saved file to get step-by-step directions and a robot schedule for the same floor.

`?plan=` opens an example (`six`, `six-block`, `six-step`, `clinic-offset`, `clinic-repeat`, `clinic-cut`, `clinic-names`, `clinic-overlap`, `clinic-gap`, `clinic-coords`) or the plan of your own that this browser keeps (`own`), `?lang=ko|en|ja` sets the language, and `?role=` opens one job: `desk` (review a plan), `field` (check one door), `owner` (read only), `staff` (a way this browser remembers), `guest` (the visitor page). Roles are views, not permissions.

## Two more questions

| | |
| --- | --- |
| [![Seven doors of an apartment at their recorded positions; door 2 is too narrow for a wheelchair.](docs/images/apartment.png)](ifc.html) | [![Three towers with the floors that a closed west lift makes longer to reach, and the plan of floor 48 with the detour.](docs/images/towers.png)](campus.html) |
| **[Can a wheelchair pass every door of this real apartment?](ifc.html)** No, only 6 of 7. The widths come from a published design model; nobody measured them on site. Try other widths, an error at each door post, or a wider door. [Notes](ifc-notes.md) | **[Which closed lift or bridge cuts off the most rooms?](campus.html)** In three made-up towers with 100 floors it is the bridges: 1,440 of 1,799 rooms, seen from tower A, floor 1. Close something else and compare the floors, the plan and the detour. [Notes](campus-notes.md) |

### Follow a route through the IFC doors

<img src="docs/images/door-clearance.png" width="625" alt="Door 2 on the path to the meter cupboard has a 0.22 m width shortfall">

In [the apartment](ifc.html), choose **Explore route in 3D** and press **Play**. The entrance-to-bedroom route passes doors 1, 3 and 7. At the default 0.90 m requirement each has 0.03 m to spare. Choose **Blocked route** to see the first unreachable destination with a confirmed width failure from the same start. Door 2 to the meter cupboard is 0.68 m wide. The marker stops before it, leaving the unverified stretch dashed. **My route** restores the view of your selection.

Choose **Inspect narrowest door** to pause and see the smallest opening on the entire selected route, even beyond a stop. Equal minima share one drawing (doors 1, 3 and 7 on the initial route). The front plane uses one horizontal scale. The centered blue block represents the assumed width. Teal edges show spare space and coral edges show overlap. The signed total is opening minus required width, so 930 − 900 gives +30 mm across both sides. With ±5 mm per post, door 2 gives −230 to −210 mm. The drawing uses nominal widths, with trial changes labeled separately from the IFC record. **Back to route** preserves the playback position.

For a blocked opening, **Blocked route → Inspect narrowest door** shows the missing width. The route search excludes trial changes and keeps only recorded doors whose width minus twice the per-post error meets the requirement. It first searches for the same destination. This eight-room, seven-door apartment has no detour to the meter cupboard. **Other destination** instead opens a separate 3D comparison without changing the original selection. At 900 mm with zero error, the bedroom route has 930 mm openings and 30 mm spare. With uncertain clearance, measure before drawing a conclusion. These checks cover width only.

Rotate the view or scrub with the slider and arrow keys. Reduced motion jumps to the endpoint. Escape closes the view. The projection uses IFC door positions and directions with the current width assumptions. The grid, gate heights, marker and connecting lines are illustrative. Playback stops at the first uncertain or failed crossing. It cannot establish room clearance or turning feasibility.

Run `python3 check.py journey` for touch, keyboard, playback and reduced-motion checks in all three languages.

## How it was checked

```sh
node --test engine.test.js plans.test.js door-check.test.js
node campus-test.js && node ifc-infer-test.js

pip install playwright && python3 -m playwright install chromium webkit
python3 check.py
ENGINE=webkit python3 check.py
```

- Walking distances against a flood fill of 300 random furnished rooms.
- Routes against an exhaustive search of 150 random plans, and the order of work on 150 more: after the last step every room is open.
- Every example fault is found under its own name, and its repair clears it.
- The apartment: the stored widths, rooms and door positions against the full extract of the model, and 56 ways at six widths against a separate walk through it.
- The 100 floors: the grid, shafts and bridges, and for every closure the sum over all floors against the ranking.
- `check.py` uses the three pages like a visitor in Chromium and WebKit: dragging, touch (Chromium only), keyboard, tracing, saving, links, roles, closures, room search, a slow line, a failed download and an altered record. No sideways scrolling, no text cut off and nothing jumping at 320, 360, 390, 820 and 1440 pixels and on a phone held sideways, in three languages, light and dark. A phone opens on the answer and its drawing, and on every page a control and what it changes are on the screen together.

## Limits

- Rooms are rectangles on one floor. An L-shaped room has to be drawn as two rooms joined by a wide door.
- The way is a line from door to door that keeps half the width free on both sides. How a wheelchair or a robot really turns, swings a door open or meets other people is not modelled.
- Widths, turning circles and slopes in the list of travellers are examples. They are not a legal standard, and the result is not a survey or an accessibility certificate.
- PDF and DWG files cannot be read. Take a screenshot and trace it.

## Data and licences

- The clinic, the six-room plans and the 100 floors are made up for this project.
- `apartment.js`, `ifc-graph.json`, `ifc-augmented.json`, `ifc-evidence.json` and `ifc-snapshot.js` are adapted from the [Schependomlaan model](https://github.com/openBIMstandards/Archive-DataSetSchependomlaan/tree/e6971d897b60f04ea28b4e3f2acf80d05f269197) by ROOT bv, © original owners, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [notes](ifc-notes.md) list what was changed.
- No third-party code is included.
- Everything else in this repository is under the [MIT licence](LICENSE).
