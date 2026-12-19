# Research failure state

A research request that fails is reported by the backend on the answer channel,
with the same `end_output` field as a real answer. Before this change the browser
rendered that text as an answer and offered Copy, follow-ups and the citation
panel over a turn that had nothing in it.

## What changed

- `dietnerd-backend/main.py`: the failure payload now carries `failed: true` and
  `failure_kind: "service"`. `end_output` is unchanged.
- `dietnerd-website/index.js`: `isFailedResult()` decides structurally - the
  marker, or a payload with nothing to show and no `session_memory_entry`. A
  marked failure renders through `showResearchFailure()`: the question stays, one
  Retry re-asks it, and Copy, follow-ups and the citation panel are not added.
- `dietnerd-website/index.css`: the failure state and the Retry button.

## Tests

`tests/research_failure_smoke.js` - fourteen assertions across three scenarios,
mocked at the API boundary and driven through the real page. Fails before the
change (the failure state never appears) and passes after.

## Known gap

A failure payload that was already stored in the `question_answer` cache still
renders through the cached-answer path, which does not consult `isFailedResult()`.
Clearing or re-rendering cached failures is deliberately out of scope here.

## Deploying

Backend change needs the FastAPI service restarted, so in-flight research requests
are interrupted. Static files (`index.js`, `index.css`) ship with the same restart.
No schema change, no migration, no new dependency.
