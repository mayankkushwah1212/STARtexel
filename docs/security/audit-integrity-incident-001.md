# Audit Integrity Incident — AUD-001

## Incident Overview

- Incident ID: AUD-001
- Investigation date: 2026-12-13
- Component: Cryptographic Audit Chain
- Environment: Local development
- Status: Root cause identified; preventive fix validated
- Historical integrity: Unresolved

## Affected Record

- Sequence: 18
- Record ID: eaf4d785-c926-475e-b5e4-084306e20341
- Action: MILESTONE_CREATED
- Created at: 2026-12-13T08:21:03.169Z

## Root Cause

The previous audit canonicalization implementation
treated JavaScript Date instances as ordinary objects.

Because Date instances have no enumerable own properties,
the dueDate field was represented as an empty object
during hash computation.

The database persisted the same field as an ISO date
string, resulting in a mismatch between the original
hash input and the persisted payload.

## Preserved Evidence

Stored SHA-256 hash:

99b79577c015a909c0a51972c489ead8e9d1b5c7dd8fb74060fbfe6bf0f71b8c

Previous hash:

0033d024097b4fb10d3bbd5cac9b761d783527edba4e733e22b65f2999147d09

External anchor:

anchors/000000000018.json

Anchor timestamp:

2026-12-13T08:21:03.173Z

The external anchor matches the stored record hash,
record identifier, previous hash and creation timestamp.

## Impact

The original dueDate value was not cryptographically
committed by the historical hash.

The matching external anchor does not establish the
integrity of that field.

The mismatch is consistent with the reproduced
serialization defect. This does not independently
prove the absence of unauthorized modification.

The complete historical chain cannot be reported
as fully verified.

## Corrective Actions

1. Normalize audit payloads before hashing.
2. Persist the same normalized payload.
3. Explicitly serialize milestone dates as ISO strings.
4. Add Date serialization regression coverage.
5. Preserve strict SHA-256 verification.
6. Preserve the original database record and anchor.

## Evidence Preservation Policy

The following operations are prohibited as a means
of concealing or bypassing this incident:

- Rewriting the historical audit payload.
- Recalculating and replacing historical hashes.
- Deleting or replacing the original external anchor.
- Silently accepting legacy hash mismatches.
- Reporting the affected chain as VERIFIED.

## Validation

The preventive fix has passed the isolated backend
regression suite:

- Test suites: 6/6
- Tests: 154/154
- TypeScript validation: Passed

These results validate the current implementation.
They do not restore historical cryptographic guarantees.

## Future Remediation

Any historical recovery must use independently
authenticated evidence and an explicitly approved,
append-only remediation procedure.

If a new integrity checkpoint or chain is introduced,
the historical incident must remain visible.

No remediation may claim that the original dueDate
was cryptographically verified by the historical hash.
