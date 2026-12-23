# Design (locked)
Concept: chalkboard and exam paper. Green board = frame (top bar, phone bottom bar), selected tab is cut out of the page, white sheet = the work.
- Tokens: top of src/style.css, light and dark. Accent green only for the main action; pencil yellow only for "needs review"; red = wrong/error.
- Brand mark: letter F made of answer bubbles (icon: raised filled bubbles, dents for empty ones).
- Four steps Đề, Phiếu, Chấm, Điểm. School name top right. One main button per screen.
- Motion: 140–380 ms, cubic-bezier(.23,1,.32,1), respects reduced motion.
- Text: sentence case, short verbs, no periods in labels, errors say what happened and what to do.

## Silk skin (2026-12-24, src/silk.css)
- Background is real-looking satin rendered by tools/silk.py (light in the page, dark in the frame and dark theme). Work surfaces float on it as opaque sheets with one shadow token `--lift`.
- Buttons: spring lift on hover, press to .95, icon nudge, a flat ring spreading on press. Buttons are flat colour, never gradient (user's rule). Nav has a sliding pill (`useThumb` in Shell.tsx).
- Only transform/opacity move. The drifting silk runs on the home screen only and stops on phones and with reduced motion.
- silk.css is appearance only and loads after style.css; layout rules stay in style.css.
