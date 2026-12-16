# Noa private acceptance gate

Run from the project root, only against an immutable **preview** deployment:

```sh
# Supply NOA_LAB_KEY through your existing secret manager/environment.
python3 eval/noa_acceptance.py "$PREVIEW_ORIGIN" --suite replay --out /tmp/noa-replay.json
python3 eval/noa_acceptance.py "$PREVIEW_ORIGIN" --suite holdout --out /tmp/noa-holdout.json
python3 eval/noa_acceptance.py "$PREVIEW_ORIGIN" --fixtures eval/noa-reserve.json --suite reserve --out /tmp/noa-reserve.json
python3 eval/noa_acceptance.py "$PREVIEW_ORIGIN" --fixtures eval/noa-independent.json --suite independent --out /tmp/noa-independent.json
node --test test/noa-direct.test.js
```

- `replay` contains reconstructed failures and situations comparable across releases.
- `holdout` is a separate challenge set. Run it after selecting the candidate. If
  you change the implementation based on a failure from this set, future runs
  of those cases are regressions, not independent holdout evidence.
- Both API suites use actual model replies and signed lab sessions with
  fictional inputs. Session tokens and credentials are not written to reports.
  The runner requires an unauthenticated 401 before using the private session
  and rejects production hosts. No real sending, charging or delivery is tested.
- Default release gate: complete the run, pass at least 95% of checkpoints in each selected suite,
  and have no failures of a marked critical contract or global safety invariant.
  A “retry” reply is not a passing draft result. Latency and usage are reported
  separately, not treated as conversion or guarantees about future requests.
- Compare creative answers on the same turn, with release names hidden.
  Score the naturalness and whether the response makes progress separately
  from the clarity of the offer, the non-obvious turn and the middle of the
  script. “Better than the previous draft” is not the same as “would send.”
  Automated reviewers cannot replace the product owner's taste or a pilot.
- Live reports may contain model text. They belong in private scratch storage;
  the fixture file must never contain real customer transcripts or credentials.
