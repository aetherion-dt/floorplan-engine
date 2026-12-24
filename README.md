# Floorplan Engine

**Who can reach which room on this floor plan, and which door has to change so that everybody can?**

Open the sample clinic: with a wheelchair there is no way from Reception to the toilet, because door 6 is 0.80 m wide. Press the button and see the way that a 0.90 m door would open. Then trace your own floor plan over a picture of it.

![A clinic plan with eight rooms. Two rooms are hatched because a wheelchair cannot reach them, and door 6 is marked. Beside the plan: the reason, a button that tries a 0.90 m door, and how many rooms each kind of traveller reaches.](docs/images/plan.png)

**한국어** — 평면도에서 누가 어느 방까지 갈 수 있는지, 어느 문을 넓혀야 하는지 보여 줍니다. 사진 위에 방과 문을 따라 그리면 내 도면으로도 됩니다. 설치 없이 `index.html`을 열면 되고, 도면은 브라우저 밖으로 나가지 않습니다.

**日本語** — 図面の上で、だれがどの部屋まで行けるか、どのドアを広げるべきかを示します。写真の上から部屋とドアをなぞれば、自分の図面でも使えます。インストールは不要で、`index.html` を開くだけです。図面がブラウザの外に送られることはありません。

## Start

Open [index.html](index.html) in a browser. There is nothing to install, no server and no network access.

1. Press **Try it with 0.90 m**. The way appears; door 8 and door 9 still keep Storage out of reach.
2. Drag a door along its wall, or press it and type a width.
3. Choose who is going, or set your own width, turning circle and slope. The strip above the slider shows up to which width this trip works.
4. Press **Use my own plan**: trace a photo, a scan or a screenshot, draw on an empty sheet, or open a plan saved earlier.
5. **Link for visitors** makes a page with only the way and its turns. The plan travels inside the link.

<img src="docs/images/visitor.png" width="260" alt="The page a visitor gets on a phone: the plan with the way drawn in, 17.1 m, and four steps from Reception to Treatment 1.">

## What goes in, what comes out

| You give | You get |
| --- | --- |
| Rooms as rectangles, doors on their walls, furniture | Faults in the drawing: a door beside its wall, a door drawn twice, overlapping rooms, small gaps, missing numbers, equal names. Most have a one-press repair |
| Width, step or slope of each door; unknown stays unknown | The shortest way from door to door around the furniture, in metres |
| Who is going: width, turning circle, steepest slope, steps or not | Rooms within reach, what stops the others, and by how much |
| | The work in order: which door or cupboard to change first, and which rooms that opens |
| | What happens when one door on the way is closed |

**Save** writes one JSON file (`"schema": "floorplan/1"`, millimetres) with the plan and the connections derived from it. `engine.js` also runs in Node: `const {analyze, inspect, repairPlan} = require('./engine.js')`.

`?plan=` opens an example (`six`, `six-block`, `six-step`, `clinic-offset`, `clinic-repeat`, `clinic-cut`, `clinic-names`, `clinic-overlap`, `clinic-gap`, `clinic-coords`), `?lang=ko|en|ja` sets the language, and `?role=` opens one job: `desk` (review a plan), `field` (check one door), `owner` (read only), `staff` (a way this browser remembers), `guest` (the visitor page). Roles are views, not permissions.

## Two more pages

These are in English only and still have an older layout.

- [ifc.html](ifc.html): door widths of one apartment from a published building model, checked one by one. [Notes](ifc-notes.md)
- [campus.html](campus.html): room search and lift or bridge closures over 100 synthetic floors. [Notes](campus-notes.md)

## How it was checked

```sh
node --test engine.test.js plans.test.js
node campus-test.js && node ifc-infer-test.js

pip install playwright && python3 -m playwright install chromium webkit
python3 check.py
ENGINE=webkit python3 check.py
```

- Walking distances against a flood fill of 300 random furnished rooms.
- Routes against an exhaustive search of 150 random plans, and the order of work on 150 more: after the last step every room is open.
- Every example fault is found under its own name, and its repair clears it.
- `check.py` uses the page like a visitor in Chromium and WebKit: dragging, touch (Chromium only), keyboard, tracing, saving, links and roles; no sideways scrolling, no text cut off and nothing jumping at 320, 390, 820 and 1440 pixels in three languages, light and dark.
- `ifc-test.js` and `campus-browser-test.js` check the two other pages. They need `playwright-core` and an installed Chrome.

## Limits

- Rooms are rectangles on one floor. An L-shaped room has to be drawn as two rooms joined by a wide door.
- The way is a line from door to door that keeps half the width free on both sides. How a wheelchair or a robot really turns, swings a door open or meets other people is not modelled.
- Widths, turning circles and slopes in the list of travellers are examples. They are not a legal standard, and the result is not a survey or an accessibility certificate.
- PDF and DWG files cannot be read. Take a screenshot and trace it.

## Data and licences

- The clinic, the six-room plans and the 100 floors are made up for this project.
- `ifc-graph.json`, `ifc-augmented.json`, `ifc-evidence.json` and `ifc-snapshot.js` are adapted from the [Schependomlaan model](https://github.com/openBIMstandards/Archive-DataSetSchependomlaan/tree/e6971d897b60f04ea28b4e3f2acf80d05f269197) by ROOT bv, © original owners, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [notes](ifc-notes.md) list what was changed.
- No third-party code is included.
- This repository has no licence of its own yet.
