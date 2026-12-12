# A retry that delivers twice

A reminder appears twice after a phone reconnects. The team wants one delivery per reminder, even if a request is retried. Two reminders with the same text are allowed.

## Pick the case that separates the explanations

Use a test queue and a recording destination. Keep the real scheduler and retry code in the path. Observe delivery IDs at the destination. A count of queue rows alone cannot tell you how many notifications arrived.

| Scenario | Observable result required |
|---|---|
| Queue one reminder offline, then reconnect twice | The destination sees one delivery. |
| Accept the first delivery but lose its acknowledgement, then retry | The destination still sees one delivery. |
| Create two reminders with identical text and different IDs | Both arrive. |
| Stay offline | Nothing arrives until the device can reconnect. |

Start with the reported scenario. Check whether the duplicate first appears when the reminder is queued, when it is retried or at the destination. Look at the identifiers at each boundary. Keep any logs local and redact message contents.

## Let the observation choose the change

If a retry has a new ID, inspect where it was regenerated. If both requests have the same ID, inspect how the destination handles repeats. Deduplicating by message text would break the third case.

Run the smallest failing case before editing. Then repeat it with the other cases after the fix. If the recording destination is all you can exercise, distinguish those results from an actual device test.

## Hand off a remaining uncertainty

A useful handoff would identify the revision tested, the cases exercised, the observed counts and any device behavior still unknown. If work moved to another checkout, compare its state before relying on those counts.
