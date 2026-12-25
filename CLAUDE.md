# Working in this repository

Read [ARCHITECTURE.md](ARCHITECTURE.md) before adding a module, a table, a job or a dependency between packages, and
[docs/writing-a-simulation.md](docs/writing-a-simulation.md) before touching `simulations/`.

- New code goes where ARCHITECTURE.md says it belongs, even when somewhere else is quicker. If the rules do not fit,
  say so and change them in the same pull request.
- Close gaps listed under "Not there yet"; never widen one. In particular, give the worker no new duties.
- The dashboard must stay fully usable while the worker is off.
- After changing how a simulation looks, moves or sounds, judge it with the `review-video` skill before showing it.
- Look up current docs for a library before using its API.
- Pull requests target `main`, one step each. Do not stack them.

## Checks

```bash
npm run typecheck                    # packages and simulations
npm run typecheck -w @reels/web      # dashboard
npm test                             # simulations, import rules, replay of published videos
npm run test:draw                    # draws every simulation; needs a browser. Run it after changing a view
npm run build -w @reels/web          # needs no database
```

If `replay.test.ts` fails, a change altered videos that are already published. Fix that, unless altering them was the
point; then update the recorded numbers in the same commit and say so in the pull request.
