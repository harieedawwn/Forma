# Forma
Offline-first PWA + Capacitor APK for Vietnamese teachers: shuffle Word exams, print answer sheets, grade by camera, export marks. UI language Vietnamese; code comments short.
Stack: Vite 7, TypeScript strict, Preact 11 + signals, no backend, no UI library. Icons lucide-preact, font Be Vietnam Pro (self-hosted).

## Commands
`npx tsc --noEmit` · `npx vitest run` (57 tests, 11 need `FORMA_DOCX=<folder of .docx>`) · `npm run build` · `node tools/icons.mjs` after changing the icon.

## Map
- src/core/docx.ts parse+normalise OOXML, answer detection · shuffle.ts seeded plans, keys, maps · build.ts write docx · html.ts/omml.ts/wmf.ts preview and print
- src/core/omr.ts locate corners → warp → read bubbles (pure, runs in omr.worker.ts) · scan.ts worker client, image/PDF loading · sheet.ts draws the Forma sheet AND its geometry (one source) · detect.ts auto-find zones, PhieuJSON import/export · templates.json built-in sheets
- src/core/answers.ts AX2 / type5 QR, Excel key · xlsx.ts own reader/writer · score.ts grading, item stats · pack.ts device transfer (.forma, animated QR) · platform.ts web vs APK
- src/store/ state.ts signals+settings+routes, db.ts IndexedDB, doc.ts open exam document · src/ui/ one file per screen · src/i18n/vi.json every UI string
- tools/android.mjs patches the generated android/ folder in CI (android/ is not committed)

## Rules
- Parsing must stay deterministic: every code re-parses the source and applies a plan to it.
- After download/print an exam is `locked`; never reshuffle a locked exam (paper copies would stop matching).
- OMR must never be silently wrong: uncertain marks get a flag. Changing thresholds → run tests/omr.test.ts and re-check on real photos.
- Never lose user data: same SBD with different answers keeps both papers.
- Defences live in: core/zip.ts (old iPhones), core/clean.ts (sanitise imported HTML), core/platform.ts `clean`/`saveFile` (file names, in-app browsers), store/state.ts `fixExam` + `onOtherTab` (bad records, two tabs), ui/Guard.tsx (crash per screen), ui/back.ts `useBack` (every new overlay must call it), ui/Qr.tsx `openCamera`/`keepCamera`/`cameraError`. Errors from saving or printing go through `saveError`.
- The device holding the Word file owns the shuffle and keys; sending an exam locks it.
- UI strings only in vi.json; when adding a key update tests/placeholders.json.
- Look: docs/DESIGN.md. Page never scrolls on desktop, only panes do. Touch targets ≥ 44px. No emoji, no hint boxes; no gradients on buttons (the silk image is the only shading).
- Don't copy code or images from DaoTN/PhieuJSON/ScanTN (third-party, obfuscated, no open licence). File formats only.
- Commit straight to main; every push deploys.
