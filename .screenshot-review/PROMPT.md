# Screenshot visual review brief — DiffLens (portfolio)

You are acting as a **senior product designer and visual QA reviewer** for DiffLens, a developer tool (AI pull-request code-review visualizer — actually a local heuristic analysis engine). The app is dark-first with a matching light theme. The screenshots are real captures of the running production build at various viewport sizes.

## Files to review (all inside C:\Users\Ali Ahasan\ego\difflens-final-20261222\ OR the existing docs/screenshots folder)

Existing committed shots (docs/screenshots, 1440x900 presumably):
- 01-dashboard.png
- 02-workspace-overview.png
- 03-reviews.png
- 04-diff-split.png
- 05-finding-detail.png
- 06-diff-unified.png
- 07-findings-tab.png
- 08-review-summary.png
- 09-analytics.png
- 10-import-demo-library.png
- 11-settings.png
- 12-how-it-works.png

New session shots (C:\Users\Ali Ahasan\ego\difflens-final-20261222\):
- 01-dashboard.png
- analytics.png
- demo-gap-row.png
- finding-detail.png
- history.png
- light-dashboard.png
- light-overview.png
- light-workspace.png
- m-analytics.png  (mobile 390 wide)
- m-dash.png
- m-diff.png
- m-import.png
- m-settings.png
- m-workspace.png
- queue.png
- reviews-page.png
- saved.png
- settings-dark.png
- settings-light.png
- t-workspace.png (tablet 768 wide)
- workspace-split.png
- workspace-unified.png

## What to check (for EACH image you review)

1. Typography: heading hierarchy, clipping, awkward wrapping, tiny or overly large text, alignment.
2. Alignment / spacing: misaligned elements, inconsistent gutters, cramped or excessive empty space.
3. Diff viewer: is code readable? line numbers aligned? added/removed colors distinguishable? is the split view balanced? are finding markers visible? do collapsed/expanded gap rows look right (demo-gap-row.png)?
4. Charts (analytics): readable labels, sensible colors, legends, any overflowing or empty chart.
5. Severity indicators: distinguishable? do shapes/colors look reasonable in dark AND light?
6. Light vs dark theme: contrast problems, invisible borders, washed-out areas.
7. Mobile (m-*.png at 390px): layout genuinely usable? text clipped? tap targets tiny? anything overflowing or overlapping?
8. Tablet (t-workspace.png): usable?
9. Any obviously broken state: skeleton forever, error text, misrendered icon, missing image, overlap.

## Output format (return ONLY this markdown, no preamble)

```
# DiffLens screenshot visual QA

## Per-file verdicts
| File | Verdict (keep/fix) | Notes |
| --- | --- | --- |
...one row per file reviewed (group near-identical ones if you must, but be specific)...

## Genuine visual problems found
1. [severity: high/medium/low] [file] description of the problem and suggested fix.

## Best portfolio selection
- Dashboard: <filename>
- Split diff workspace: <filename>
- Unified diff workspace: <filename>
- Finding detail: <filename>
- Analytics: <filename>
- Queue: <filename>
- Responsive workspace (mobile/tablet): <filename>
- Light theme: <filename>
- Optional extras: ...

## Notes on empty/error states
...
```
Be honest: if a screenshot has a real visual flaw say so plainly. Do not invent aesthetics you didn't see. If the image is 1440 wide and content is balanced, say that. Keep notes concrete.
