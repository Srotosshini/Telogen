# Telogen

A webcam mirror in which the viewer's body slowly thins while their hair starts to fall: weight loss and hair loss arriving together, as they can for people on GLP-1 drugs.

*A mirror that gives you what you wanted and quietly takes something you didn't agree to.*

The full concept, research, design and build plan are in [PLAN.md](PLAN.md).

## Privacy

All machine learning runs in your browser. No camera frame is stored, uploaded or logged.

## Run it locally

The camera only works over HTTPS or on `localhost`, so open the piece through a local server rather than by double-clicking `index.html`.

With Node.js installed:

```bash
npm start
```

Or with Python:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Deploy

Every push to `main` publishes the site to GitHub Pages through `.github/workflows/deploy.yml`. Pages must be set to deploy from GitHub Actions: in the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.

## Built with

- [p5.js](https://p5js.org/) 1.11.13
- [ml5.js](https://ml5js.org/) 1.5.1

Both are loaded from a CDN at the exact versions above, set in `index.html`.

## Status

Stage 0 of 7: setup. The page shows the loaded library versions on a blank canvas.
