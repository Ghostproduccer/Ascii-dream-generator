A browser tool that turns images, videos and your webcam into ASCII art, with PNG, JPG, SVG, TXT, frame and MP4 export.

## Run the app

1. Install the dependencies: `npm install`
2. Start the development server: `npm run dev`
3. Open the URL printed in your terminal.

## Scripts

| Command                | What it does                             |
| ---------------------- | ---------------------------------------- |
| `npm run dev`          | Development server with hot reload       |
| `npm run build`        | Production build into `dist/`            |
| `npm run preview`      | Serves the production build locally      |
| `npm test`             | Runs the unit tests (Vitest)             |
| `npm run lint`         | Checks the code with ESLint              |
| `npm run format`       | Formats the code with Prettier           |
| `npm run format:check` | Checks formatting without changing files |

## Project structure

```
src/
  constants.js          Charsets, slider ranges, defaults, export formats
  router.js             Routes (/generate is lazy-loaded and needs a source)
  stores/               Pinia store: selected source + generator settings
  render/               WebGL2 renderer, glyph atlas, tone mapping, MP4 export
  utils/                Pure helpers: grid/SVG building, zip, downloads, naming
  composables/          Reusable Vue logic (ticker, pinch zoom)
  components/           UI components (AsciiGeneratorSketch drives the renderer)
  views/                Pages: LandingView and AsciiGeneratorView
public/
  _headers              Cloudflare Pages cache and security headers
```

## Browser support

The preview needs WebGL2. Video export uses WebCodecs for MP4 and falls back to MediaRecorder where WebCodecs is missing.

## Deploy (Cloudflare Pages)

- Build command: `npm run build`
- Output directory: `dist`
- Node version: 20 or newer

Unknown paths fall back to `index.html` automatically (no `404.html` is built), so history-mode routes work without a redirects file.
