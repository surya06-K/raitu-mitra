# API smoke test

Checks a running server against `shared/contract.md`. Needs Node 20+; no dependencies to install.

Start the server in mock mode with no `DATABASE_URL` (in-memory DB):

    cd server && MOCK_LLM=1 npm run dev

Then, from the project root:

    node e2e/smoke.mjs
    API_URL=http://localhost:4100 node e2e/smoke.mjs

Prints PASS/FAIL per check (with the request and response on failure) and exits non-zero if anything failed.

## Weather failure path

Start the server so that its weather call fails (the contract does not define how), then run:

    EXPECT_WEATHER_FAIL=1 node e2e/smoke.mjs

This asserts a failed `get_spray_window` step, `retry`, `error` and `replan` trace events, and a completed run.

## Notes

- Each run registers three users with random phones. Use a throwaway database.
- The vague-text check relies on the mock LLM returning `needs_clarification` for "something is wrong".
- The approve and reject flows use disease `unknown`, because only then does the contract guarantee a `notify_agri_officer` step.
