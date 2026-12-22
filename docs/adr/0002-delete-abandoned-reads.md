# Delete abandoned Reads

A Read is in progress, paused or finished; there is no abandoned state. When the Owner gives up on a Book for good, the Read is deleted together with its Reading Sessions. We considered an explicit abandoned state, and keeping such Reads paused forever, and chose deletion.

## Consequences

- Deletion is permanent, so the app asks for confirmation first.
- Pages and days from the deleted sessions disappear from statistics and Streaks, so past figures can change.
