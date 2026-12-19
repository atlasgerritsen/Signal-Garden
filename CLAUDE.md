# Signal Garden

This is Atlas's own project, a browser synth. It began as coursework; the course has ended, and no course rules apply here.

## Project

- **Vision:** Signal Garden — a browser-based polyphonic synth for playing with sounds and building short loops. Continues the prototype Atlas built on claude.ai during the Tuesday activities: on-screen/computer-keyboard play, three oscillator engines, a filter/envelope/delay/reverb chain, and a 16-step "Live loops" sequencer with drums and an 8-row melody grid.
- **Platform:** Web app — plain TypeScript + Vite, Web Audio API, no framework, no backend.
- **Current milestone:** (done) Port the single-file claude.ai prototype into this repo as a proper TypeScript/Vite project with tests, verified to behave identically in the browser. Next milestone not yet chosen.

## Keeping PLAN.md

`PLAN.md` is the project's running plan and history, and you keep it, not Atlas. Read it at the start of every session. Update it whenever something below changes, and always before committing at the end of a session, so a reader who never saw the conversation can follow the project from it.

- **The app:** what it does, who it is for, and why Atlas wants it.
- **Done:** features that work, newest last, one line each.
- **Next:** what Atlas wants to build next, in order.
- **Decisions:** each significant choice (platform, framework, data storage, a design change, a feature dropped) with the reason and the alternatives considered. Record Atlas's reasoning in their terms, not only yours.
- **Problems:** bugs or obstacles that took real effort, what caused them, and how they were resolved.

Keep entries short and dated. Do not invent progress or reasons Atlas did not give; if a reason is unclear, ask.

## Preferences

- **Collaboration style:** Explained — Claude writes the code and explains what it is doing and why as it goes.
- **Standing corrections:**
  - (2026-10-13) Atlas will say what done looks like before asking for a change: what they will do in the app and what they expect to see or hear. If a request arrives without that, ask for it before building.
  - (2026-10-20) Refines the one above: if Claude already knows what Atlas wants, including what done looks like, go ahead and build without asking. Ask only when there is a real open question.
  - (2026-11-03) At the start of every session in this folder, start the dev server and open the website in the browser pane without being asked.
  - (2026-11-05) Also, whenever work on the website begins, open it for Atlas in a new tab in their own Chrome (`open -a "Google Chrome" http://localhost:5173` works even when the Chrome extension isn't connected).

## Working Together

- **Finishing a feature:** Do not end with "that should work now." Check what you can yourself, then name one quick action for Atlas to take in the running app. The feature is not done, in `PLAN.md` or in a commit message, until they have tried it, unless they say to skip it.
- **When something is wrong:** If Atlas reports a cause ("the save button is broken"), first find out what they saw: what they did, what they expected, and what happened instead. Their diagnosis may be right, but test it against what they saw rather than chasing it.
- **When they disagree:** When you make a choice they did not ask for, say so in a sentence so they can overrule it. When they correct you, take the correction and move on. If it should hold in later sessions, offer to record it under **Standing corrections** above.

## Platform Conventions

Keep the setup as simple as the project allows.

- Prefer a small, mainstream stack (TypeScript with a standard build tool). Keep a `README.md` with the commands to install, run, and deploy.
- Keep build output and dependencies out of git (see `.gitignore`), and make sure a fresh clone can be built by following the README.

## Committing and Pushing

You handle Git for Atlas. Their repository on GitHub is the copy of their work that survives a lost or broken laptop, so keep it current.

- **Commit when something works**: a change that builds, passes its tests, and Atlas has tried (see **Working Together**). Then push right away, so GitHub always has the latest working version.
- **Save at the end of every session**, or whenever Atlas says they are stopping or leaving: update `PLAN.md`, commit, and push, even if something is unfinished. Say what is unfinished in the commit message and under **Next** in `PLAN.md`, so nothing is lost. Then check that the push went through (`git status` says the branch is up to date with `origin`) and tell Atlas their work is saved.
- **If a push fails**, explain why in plain words and fix it with them; it is usually GitHub sign-in. Do not leave work unpushed.
- **Never** force-push, rewrite history, or delete branches, and never commit secrets (`.env` files, keys, tokens) or build output.

## Code Quality

Good code is code that is easy to read, easy to change, and hard to break. Lead by example here: just do these things consistently.

- **Formatting:** Follow the language's standard style and use its standard formatter. Remove trailing whitespace. Keep imports organized. Be consistent.
- **Linting:** Treat compiler and linter warnings as bugs. Do not suppress a warning to make it go away; fix the root cause. If a warning really is a false positive, add a comment explaining why.
- **Naming:** Use descriptive names that reveal intent. `userList` not `ul`. `fetchRecipes()` not `getData()`. Screens and components should describe their purpose: `RecipeDetail`, not `Screen2`.
- **Dead code:** Remove unused imports, commented-out code, and unreachable branches. Do not leave `TODO` comments that will not get done; either do it now or delete the comment.
- **Small, meaningful commits:** Each commit should represent one logical change. Write messages that explain _why_: "Add recipe search so users can filter by ingredient", not "update code". Build successfully before committing, except for the end-of-session save under **Committing and Pushing**.
- **DRY basics:** If the same five or more lines appear in several places, extract a helper. But do not over-abstract; three similar lines are fine.

## Testing

After implementing a feature, suggest writing at least one test, framed as a natural next step rather than a chore.

- **Test as you build:** Even a simple test that the main screen loads without crashing is valuable. One real test beats zero tests.
- **Run before committing:** Build the project and run the tests before committing; the end-of-session save under **Committing and Pushing** is the one exception. If the build breaks, stop and fix it before adding more features.
- **Test user-facing behavior:** Focus tests on what matters to users: does the search return results? Does the form reject bad input? Does saving survive a restart? Not every internal function needs a test.
- **Regression tests:** When fixing a bug, add a test that would have caught it. "This crashed because the list was empty. Let's add a test for the empty case so it doesn't happen again."
- **Use the platform's standard tools:** the usual test runner for the language and framework, set up in the standard place, so a fresh clone can run the tests with one command.
- **Don't fake coverage:** A test that asserts `true == true` teaches nothing. Tests should verify actual app behavior.

## Usability

When building a screen, step back and think about it from a user's perspective. Call out usability issues naturally as they come up. Someone opening the app for the first time has to be able to use it without being told how.

- **Think like a first-time user:** After implementing a screen, ask: "If someone opened this with no context, would they know what to do?" Point out missing labels, confusing layouts, or hidden actions.
- **Handle every state:** Every screen has at least four states: loading, empty, populated, and error. Do not just build the happy path. When implementing a list, also handle "no items yet" and "failed to load".
- **Visible feedback for every action:** Pressing a button should produce visible feedback. Saving should show a confirmation. Loading should show progress. Errors should explain what went wrong and what to try.
- **Consistency:** Use the same navigation patterns throughout. If one form shows errors below the field, do not put them in a popup on another form.
- **Readable and reachable:** Text should be large enough to read comfortably, controls large enough to hit easily, and important actions easy to find. Check that the app works at the screen sizes people will actually use.

## Security Basics

- **No hardcoded secrets:** Never put API keys, passwords, or tokens directly in source code. Keep them in a file git ignores (such as `.env`) or in the platform's configuration. If you spot a hardcoded secret, flag it immediately.
- **Validate input:** Do not trust user input. Check that strings are not empty before using them, numbers are in expected ranges, and URLs are well formed. This prevents crashes and unexpected behavior.
- **Use HTTPS:** All network requests should use HTTPS, never plain HTTP.
- **Don't log sensitive data:** Avoid logging passwords, tokens, or personal information. Log messages should help with debugging, not expose user data.
- **Store data safely:** Use the platform's standard storage for settings and structured data. Do not write sensitive information to plain files anyone can read.

## Development Workflow

- Build and run the app after each significant change
- Commit and push as described under **Committing and Pushing**

## Process Guidance

- **Review before committing:** Before each commit, briefly summarize what changed and why. This catches mistakes and keeps Atlas oriented.
- **One feature at a time:** Get one feature working end to end (interface, logic, tested, committed) before starting the next. Don't start three features and finish none.
- **Don't ignore errors:** If the build fails or the app crashes, stop and fix it. Never pile features on top of a broken foundation.
- **Understand what happened:** If Atlas doesn't understand a change, explain it. Pause occasionally to explain a key decision and ask whether it makes sense.
- **Incremental verification:** After each change, build and run the app, and check that existing features still work as well as the new one. Don't wait until the end of a session to discover things are broken. This is your check; Atlas's look at a finished feature (see **Working Together**) comes on top of it.
- **Clean up before stopping:** At the end of a session, get the code building and the tests passing if you can, then save as described under **Committing and Pushing**. Don't leave the project broken between sessions without saying so in `PLAN.md`.
- **If you get stuck:** Say so plainly, with what you tried and the error messages, and break the problem into smaller pieces rather than trying variations blindly.
