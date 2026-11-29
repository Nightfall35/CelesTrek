# CelesTrek

**A live 3D globe of the satellites and space junk orbiting Earth, with predictions of when to look up.**

CelesTrek runs entirely in your web browser. It downloads public orbit data, works out where every satellite is right now, and draws them moving around a 3D Earth. Then it answers practical questions: when does the space station pass over my house, can I actually see it, and which objects are about to pass dangerously close to each other?

## Demo

> **Demo video:** _(add the video here)_

## What you can do

- **Watch thousands of satellites move in real time** on a 3D Earth you can spin and zoom. Dots are colored by the kind of orbit they are in, and you can switch each group on or off.
- **Click any dot** to see its name, how high it is, how fast it is going, and how old its orbit data is.
- **Find out when something flies over you.** Set your location and pick a satellite, such as the International Space Station. You get a list of upcoming passes with start times, how high it climbs, and which direction it goes.
- **See which passes you can actually see.** A satellite is only visible when the sky is dark where you are *and* the satellite is still lit by the sun. Tick "Only visible passes" to hide the rest.
- **Get a sky map for each pass**, a circular chart that shows where in the sky to look, as if you were lying on your back looking up.
- **Add passes to your phone's calendar.** Download a file covering the next seven days, with an alert 10 minutes before each pass.
- **Check for close calls.** One button scans the whole catalog for pairs of objects that will pass within a few kilometers of each other in the next 24 hours. Click a result to jump the globe to that moment and watch it happen.
- **Show space debris** from four famous events: the 2007 Chinese missile test (Fengyun-1C), the 2009 satellite collision (Cosmos 2251 and Iridium 33), and the 2021 Russian missile test (Cosmos 1408). You can include the debris in the close-call check too.
- **Control time.** Pause, or run at 10×, 60× or 600× speed, and see the orbit path and ground track of the satellite you picked.
- **Day and night** are shaded on the globe, so you can see where the sun is.

## Try it

**Online:** _(add your link here once it is published)_

**On your own computer:**

1. Download or clone this repository.
2. Open a terminal in the project folder and start a small local web server:
   ```
   python3 -m http.server
   ```
3. Open <http://localhost:8000> in your browser.

Opening `index.html` by double-clicking it will not work, because browsers do not allow modules to load from plain files. You also need an internet connection, because the orbit data and the 3D libraries are loaded from the web.

## How it works, in plain words

1. **The data.** [CelesTrak](https://celestrak.org) publishes the orbit of nearly every tracked object as a small set of numbers. These are called orbital elements, or TLEs. They describe the shape of the orbit and where the object was at a certain moment.
2. **The math.** A standard formula called SGP4 turns those numbers into a position at any moment you ask about. The page calls it for every satellite a few times a minute and fills in the motion in between.
3. **The picture.** [three.js](https://threejs.org) draws the Earth and the dots. Satellites are drawn in a fixed frame of reference while the Earth turns underneath them, which keeps the day/night line and the ground tracks correct at any speed.
4. **Passes.** For one satellite, the page steps through the next day or week and checks, every 30 seconds, whether it is above your horizon. It then narrows each pass down to about a second. Visibility adds two checks: the sun must be well below your horizon, and the satellite must not be in Earth's shadow.
5. **Close calls.** Comparing every pair of 14,000 objects would be far too slow. Instead, the page sorts objects into a 3D grid and only compares neighbors, then refines the few matches. This runs in a background thread so the page stays responsive.

## Good to know

- **These are predictions from public data, not safety-grade results.** Orbit data gets less accurate every day after it is published, so passes a few days away can be off by a minute or more. Close approaches are screening alerts and not collision probabilities, because public data does not include the uncertainty that real collision assessments need.
- **"Visible" means physically possible to see.** It does not account for weather, buildings or trees, or how bright the satellite actually is.
- **Your location stays in your browser.** It is saved on your own device so you do not have to enter it again, and it is never sent anywhere. The only network requests are to CelesTrak for orbit data and to a public CDN for the 3D libraries.
- **Please be gentle with CelesTrak.** The page keeps downloaded data for two hours so it does not ask for the same thing repeatedly. See [CelesTrak's usage policy](https://celestrak.org) if you run a busy copy of this project.

## What is in the folder

| File | What it does |
| --- | --- |
| `index.html` | The page itself: layout, controls, and the code that ties everything together |
| `data.js` | Downloads orbit data from CelesTrak and keeps a copy for two hours |
| `propagate.js` | Turns orbit data into positions and sky angles |
| `globe.js` | The 3D Earth, the satellite dots, orbit paths, and click-to-select |
| `classify.js` | Sorts satellites into orbit types and defines their colors |
| `passes.js` | Finds upcoming passes and works out which are visible |
| `sun.js` | Where the sun is, and whether a satellite is in Earth's shadow |
| `skyplot.js` | Draws the circular sky map |
| `ics.js` | Builds the calendar file |
| `conjunctions-core.js` | The close-call search |
| `conjunctions.worker.js` | Runs that search in the background |
| `debris.js` | Loads the four space-debris groups |

## Built with

- [CelesTrak](https://celestrak.org) for the orbit data
- [satellite.js](https://github.com/shashwatak/satellite-js) for the SGP4 math
- [three.js](https://threejs.org) for the 3D graphics
- [jsDelivr](https://www.jsdelivr.com) to deliver the libraries

## Ideas for later

- Point a real antenna or light at the satellite using an Arduino
- Brightness estimates for passes
- An installable phone version that works offline

## License

No license has been chosen yet.
