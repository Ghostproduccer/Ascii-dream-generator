A simple tool for generating ASCII art from your images.

## Run the app

1. Install the dependencies: `npm install`
2. Start the development server: `npm run dev`
3. Open the URL printed in your terminal.

## Scripts

| Command           | What it does                        |
| ----------------- | ----------------------------------- |
| `npm run dev`     | Development server with hot reload  |
| `npm run build`   | Production build into `dist/`       |
| `npm run preview` | Serves the production build locally |
| `npm test`        | Runs the unit tests (Vitest)        |
| `npm run lint`    | Checks the code with ESLint         |
| `npm run format`  | Formats the code with Prettier      |

## Project structure

```
src/
  constants.js          Charsets, slider ranges, defaults, download formats
  router.js             Routes (/generate is lazy-loaded and needs an image)
  stores/               Pinia store: selected image + generator settings
  utils/ascii.js        Pure image-to-ASCII logic (tested in ascii.test.js)
  utils/download.js     Browser download helpers
  composables/          Reusable Vue logic (useTicker for animations)
  components/           UI components (AsciiGeneratorSketch draws with p5)
  views/                Pages: LandingView and AsciiGeneratorView
```
