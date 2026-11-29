# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Playwright Documentation Recorder - an npm workspaces monorepo with CLI and desktop tools for recording browser interactions with on-demand screenshots and element highlighting. Generates rerunnable Playwright scripts with markdown documentation.

### Packages

| Package | Path | Description |
|---------|------|-------------|
| `@doc-recorder/cli` | `packages/cli/` | Command-line recorder tool |
| `@doc-recorder/desktop` | `packages/desktop/` | Electron desktop app with GUI |
| `@doc-recorder/shared` | `packages/shared/` | Shared utilities (script/markdown generation) |

## Commands

```bash
# Install all dependencies (workspaces)
npm install

# CLI - Start recording
npm run record <url> [options]
npm run record https://example.com -o ./my-docs -t "Guide"

# Desktop - Launch Electron app
npm run desktop

# Desktop - Build for distribution
npm run desktop:build

# Desktop e2e tests (Playwright driving Electron; runs hidden, E2E_HEADED=1 to watch)
npm run test:e2e

# Replay a recorded session
node doc-output/recorded-script.js

# Generate video from recorded actions (requires ffmpeg)
node generate-recording.js <actions.json> [options]
```

### CLI Options
| Option | Description | Default |
|--------|-------------|---------|
| `-o, --output <dir>` | Output directory | ./doc-output |
| `-v, --viewport <size>` | Viewport (WIDTHxHEIGHT) | 1280x720 |
| `-t, --title <title>` | Document title | none |
| `-s, --separator <sep>` | Screenshot separator | `---` |
| `--screenshots-only` | Skip recording clicks/fills | false |
| `-c, --css <css>` | Custom CSS to inject (hide elements) | none |
| `-cf, --css-file <path>` | Path to CSS file to inject | none |
| `--refetch <dir>` | Refetch screenshots from recording | - |
| `-n, --non-interactive` | Skip interactive prompts (requires URL and title) | false |
| `-ns, --no-separator` | Disable screenshot separators in markdown | false |

### Video Generation Options
| Option | Description | Default |
|--------|-------------|---------|
| `-o, --output <dir>` | Output directory | ./recording-output |
| `-f, --format <fmt>` | Format: mp4, gif, webm | mp4 |
| `--fps <n>` | Frame rate | 2 |
| `--width <n>` | Video width | 1280 |
| `--height <n>` | Video height | 720 |
| `--note-position <pos>` | Note overlay: top, bottom | bottom |
| `--action-gifs` | Generate individual GIFs for each action | false |
| `--gifs-only` | Skip full video, only generate action GIFs | false |

## Shortcuts

### Mouse
| Action | Result |
|--------|--------|
| `Ctrl+Click` | Highlight clicked element |
| `Ctrl+Hover` | Preview highlight on element (without locking) |

### Keyboard
| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+S` | Take screenshot |
| `Ctrl+Shift+K` | Screenshot with note |
| `Ctrl+Shift+F` | Full page screenshot |
| `Ctrl+Shift+H` | Record hover + toggle highlight |
| `Ctrl+Shift+X` | Clear highlight |
| `Ctrl+C` | Stop and save |

## Architecture

### @doc-recorder/cli (`packages/cli/`)

`DocRecorder` class in `index.js`:

- **Browser orchestration**: Launches Chromium via Playwright with configurable viewport, injects recording scripts into pages
- **Action recording**: Captures clicks, form inputs, and navigations via DOM event listeners
- **Selector generation**: Prioritizes: `#id` > `[data-testid]` > `[role][aria-label]` > text content > class combos > CSS path
- **Screenshot capture**: Via keyboard shortcuts, with highlight overlay and optional markdown notes
- **Output generation**: Uses `@doc-recorder/shared` for script and markdown generation

Communication between browser and Node via `page.exposeFunction()`:
- `__recordAction` - logs clicks/inputs
- `__takeScreenshot` - captures screenshot with optional note
- `__notifyHighlight` - tracks highlighted element

**In-browser UI elements** (auto-hidden during screenshots):
- Shortcuts legend panel (bottom-right)
- Note dialog with markdown toolbar (Bold, Italic, H1, H2, Lists, Code, Link)

### @doc-recorder/desktop (`packages/desktop/`)

Electron app with IPC architecture:

```
src/
├── main/           # Main process
│   ├── main.js     # App entry, window creation
│   ├── ipc-handlers.js   # Recording control handlers
│   ├── file-manager.js   # Save/load recordings
│   └── settings-store.js # Persistent settings
├── renderer/       # Renderer process
│   ├── index.html  # Main UI
│   ├── renderer.js # UI logic, webview management
│   └── preload.js  # Context bridge
└── webview/        # Webview scripts
    └── webview-preload.js
```

- **Electron Store**: Persists window bounds, output directory, viewport, recent URLs
- **Webview**: Embeds recording target with injected preload scripts
- **Tailwind CSS**: Styling via `src/renderer/styles/`

Desktop-specific features:
- Viewport presets (WSXGA+, Full HD, HD, Mobile, Mobile Landscape, Tablet, Tablet Landscape, Custom)
- Screenshots-only mode with credentials warning
- Custom CSS injection (hide cookie banners, popups, etc.)
- Refetch screenshots from existing recordings
- Draggable recorder panel (constrained to viewport)
- "+" button to start new recording (hidden during active recording)
- Built-in markdown editor with live preview
- Project management (create, edit, delete projects; move recordings between projects)
- Screenshot editing (blur regions, annotations, reset to original)
- Action log visibility toggle

### @doc-recorder/shared (`packages/shared/`)

Shared utilities consumed by CLI and desktop:

- `generateScript(recording)` - Creates rerunnable Playwright script
- `generateMarkdown(recording)` - Creates markdown with optional YAML front matter
- `slugify(text)` - Converts titles to valid filenames
- `refetchScreenshots(dir, options)` - Replays goto/screenshot actions to regenerate images
- `getLegendHTML()`, `getLegendStyles()`, `getKbdStyles()` - Shared recorder UI templates
- `applyBlurRegions()`, `renderAnnotations()` - Image processing for screenshot editing
- `generateActionGif()`, `generateAllActionGifs()` - Per-action GIF generation

## Output Structure

Both CLI and desktop output to `doc-output/` (or custom dir):
- `recorded-script.js` - Rerunnable Playwright script
- `screenshots/` - Captured PNG screenshots
- `<title>.md` - Markdown with front matter (filename is slugified title, e.g., `getting-started.md`)
- `actions.json` - Action log with title, viewport, mdFilename, and actions array

## Build Maintenance

When adding or updating runtime (main-process) dependencies in `packages/desktop/package.json`, you MUST update the `dependencies` list in `packages/desktop/scripts/prebuild.js` with the new modules and their transitive dependencies.

**Why:** `prebuild.js` copies a hand-maintained list of main-process modules into `packages/desktop/node_modules`, and `scripts/afterPack.js` repacks `app.asar` with exactly those. Missing dependencies cause runtime errors like "Cannot find module 'xyz'" in the packaged app only. Renderer dependencies (React, Radix, marked) are bundled by Vite and don't belong in the list.

**How to update:**
1. Add the dependency to package.json and run `npm install`
2. Check its transitive deps: `npm ls <package-name> --all`
3. Add each top-level module to the `dependencies` array in `scripts/prebuild.js`
4. Run `npm run desktop:build` and check the log shows `0 not found`
5. Run the e2e suite against the packaged app:
   `E2E_APP_PATH="dist/mac-arm64/Documentation Recorder.app/Contents/MacOS/Documentation Recorder" npx playwright test -c packages/desktop/e2e`

**Electron version:** `electron` is pinned exactly in both package.json files; electron-builder reads that pin, so don't add `electronVersion` to `electron-builder.yml` (a unit test enforces this).

**Pre-commit hook:** A build test runs automatically when package.json, package-lock.json, or electron-builder.yml changes.

## Video Generation

`generate-recording.js` replays `actions.json` in headless mode, capturing frames with highlight overlays, then encodes to video via ffmpeg.

- Replays goto, click, fill, screenshot actions
- Applies animated highlight overlays to targeted elements
- Renders note annotations as styled overlays (markdown supported)
- Filters out internal recorder UI actions automatically
- Supports Playwright text selectors (`:text("...")`)
- Falls back to keeping raw frames if ffmpeg unavailable

