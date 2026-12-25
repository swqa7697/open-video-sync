---
name: ui-optimize
description: Improve the existing Open Video Sync frontend through proactive local UI skill discovery, rendered before/after comparisons and interaction checks. Use for layout, responsive behavior, accessibility, component polish, motion or screenshot-driven UX fixes.
---

# Optimize the Open Video Sync frontend

Read [AGENTS.md](../../../AGENTS.md),
[CONTRIBUTING.md](../../../CONTRIBUTING.md),
[web guidance](../../../modules/web/README.md) and the affected
[PRD](../../../specs/PRD.md) and [DESIGN](../../../specs/DESIGN.md) contracts.
Respect the user's scope. Assessments stay read-only. For improvements, work on
the implemented Vue surface through verification. Avoid unrelated redesigns and
new product features.

Trace `modules/web/src/main.ts` through `App.vue` to the owning `features/`
component, shared `components/` primitives, `style.css` tokens, Pinia stores and
regression tests. Use Vue 3 Composition API, strict TypeScript, Vite+ and pnpm.
Keep player instances, files, object URLs, raw provider responses and timers
outside serializable stores.

## Actively discover UI skills on every run

**Before choosing changes, search the current skill catalog and inspect
available local UI skills under `~/.agents/skills` when present.** Look for
relevant design, accessibility, platform, responsive, interaction, visual
testing and motion skills by description, including names outside this list. Do
not wait for the user to name a companion. Use the catalog's actual paths and
policies. Check frontmatter and invocation metadata for restrictions. Honor
explicit-only settings such as `disable-model-invocation` or
`allow_implicit_invocation: false` and any user exclusions.

Select the few relevant, permitted companions. Announce each exact canonical
name before use, read the selected SKILL.md and apply the relevant guidance to a
specific subtask. Do not install, fetch or copy skills, or load every UI skill
indiscriminately. If no suitable companion is available, report the limitation
briefly and continue with the complete workflow below.

| Candidate when available                     | Use within this task                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `emil-design-eng`                            | Default component craft, hierarchy, visual balance, interaction feedback and restraint         |
| `find-animation-opportunities`               | Proactively assess useful motion during baseline inspection even when motion was not requested |
| `animate`                                    | Assess concrete candidates and implement justified Vue or CSS motion                           |
| `remove-animations`, `animation-performance` | Remove counterproductive motion or investigate measured rendering stalls                       |
| `review-animations`, `improve-animations`    | Focused review or broader audit when scope and invocation policy allow                         |
| `mobile-native`, `apple-design`              | Touch, safe areas, scrolling, gestures, materials and interruptible interactions               |
| `break-ui`                                   | Dedicated stress testing with realistic boundary data                                          |

Respect explicit invocation requirements for `prototype` and `pick-ui-library`.
Never replace the project's framework with a companion's examples. Keep
discovery and audits read-only. Resume the requested implementation after
advisory work.

## Render a baseline in the real application

1. Name the visible problem and an observable success criterion. With no named
   surface, inspect the application and prioritize a concrete usability issue.
   Read the owning browser journey before adding any captures or coverage.
2. Use `make install` when dependencies are missing, then
   `make browser-install`. Keep locked dependencies and browser versions
   constant. For optional hot reload start `make dev` with an isolated
   `OVS_DATA_DIR` under `.misc/` and run `make dev-web` separately. Keep Go at
   `http://127.0.0.1:8080` and use the Vite proxy at `http://127.0.0.1:5173` or
   `http://localhost:5173`.
3. Capture the baseline **before editing** on the Go-embedded production app
   over direct HTTP. Run `make test-e2e`. Inspect
   [Playwright configuration](../../../modules/web/playwright.config.ts),
   [fixtures](../../../modules/web/playwright-fixtures.ts) and `tests/e2e/`. Use
   Chromium and Firefox, plus the mixed-browser playback project when relevant.
   For focused iteration run `make build` then
   `pnpm --dir modules/web run test:e2e --grep 'responsive room layouts'` or
   substitute the owning journey. Each test gets a fresh server and database.
   `OVS_E2E_PORT` sets the first worker port.
4. Reuse `shell.spec.ts` for layout, language, preferences and dialogs,
   `commands.spec.ts` for Quick actions and `playback.spec.ts` for actual player
   interactions. Use the appropriate policy, import, buffering, autoplay or
   intercepted Bilibili journey as needed. Use synthetic sessions, generated
   local media and intercepted platform requests. Never exercise a user's
   platform account or live deployment.
5. Fix browser version, viewport, pixel ratio, zoom, theme, locale, data and
   state for comparison. Start with 1440×900, 1024×768 and 390×844. Include
   320×844, short viewports, enlarged text and long Chinese or unbroken titles
   where relevant. Cover loading, empty, populated and error states in scope.
   Distinguish connection, access, autoplay, waiting and synchronization
   problems.
6. Playwright's default screenshots and traces are failure-only. Capture the
   exact state explicitly when needed. Open the PNGs with an image viewer.
   Preserve sanitized comparisons in `.misc/browser/reviews/<task>/before/` and
   `after/` before another run replaces `.misc/e2e/results/`. Record the
   revision, local changes, fixture, browser, commands, viewports and
   limitations. Keep recordings and reports there too. Never commit screenshots
   or touch `.tmp/`.

## Inspect, change and compare

- Check hierarchy, alignment, spacing, contrast, reachability and layout shifts.
  Reuse existing controls and tokens. Keep the header and primary actions inside
  the viewport. Long lists, dialogs and detail popovers may scroll internally.
  Keep form actions stable and video fitted to the source aspect ratio with room
  for controls and member panes.
- Verify English and Simplified Chinese in light and dark modes as relevant.
  Preserve matching `i18n/en.json` and `i18n/zh-CN.json` keys, translated
  message descriptors and browser-local appearance and language choices. Render
  names, titles, errors and danmaku as text.
- Exercise real mouse, touch and keyboard input. Check focus feedback, native
  editing, top-overlay key isolation, Escape and focus restoration. Preserve
  focus with the existing color cues. Ensure menus, dialogs, seeking and
  shortcuts cannot accidentally send shared playback commands. Keep player
  commands immediate and check server permissions, local volume, mute, quality,
  fullscreen and danmaku separately from shared playback state.
- Proactively assess motion during baseline review, even without an explicit
  animation request. Judge frequency, purpose, latency, cancellation, reversal,
  reduced motion and rendering cost. Implement justified feedback within the
  requested scope. Prefer existing tokens, Vue transitions, CSS or WAAPI. Keep
  keyboard actions, position and live telemetry immediate. A reasoned decision
  to add no motion is valid.
- Make one focused change at a time. Preserve media-change cancellation,
  disposal and separation between remote updates and user intent. Reuse existing
  regressions, extend the closest scenario for a gap and add coverage only for a
  distinct uncovered outcome. Never hide essential controls, trim test data,
  weaken assertions or suppress errors to force a pass.
- Render identical states again, open fresh PNGs and compare with the baseline.
  Verify behavior through assertions and real interaction. Check for clipping,
  displaced controls, lost focus, repeated announcements, broken media and
  console errors. For motion exercise entry, exit, rapid reversal, reduced
  motion and relevant pointers. Use recordings or traces for timing claims.
  Iterate until the evidence supports the change.

## Verify and report

Update affected usage and unreleased user-visible notes. Format touched files
and run `make check`, `make test test-race`, `make build` and `make test-e2e`
in order. Run
`make image image-smoke` for packaging or embedded serving changes and
`make proxy-smoke` for proxy changes. Inspect the final diff and run
`git diff --check`. Repeat captures after the last rendering change.

Preserve direct HTTP beyond loopback. Never send local file data, paths,
handles, object URLs, platform credentials or signed playback URLs to OVS or
diagnostics. Distinguish offline fixtures from live Bilibili control, state
reporting, danmaku and session isolation. Report emulation, unavailable hardware
and any unverified visual states. If rendering or image viewing fails, finish
independent checks.

Give a concise Before / After / Why comparison with accessible image links per
session policy, the selected companions, the motion decision, browser versions,
checks and remaining limits. Clean up owned preview processes when no longer
needed. `ui-optimize` alone does not authorize staging, committing, pushing or
publication.
