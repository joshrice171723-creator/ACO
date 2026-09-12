# Company memory

The vault is the shared, portable knowledge layer. Obsidian and Astra edit the same Markdown files. There is no paid embedding service or second copy to synchronize.

## What belongs where

- **Company direction:** founder-approved goals and boundaries.
- **Decision register:** explicit decisions, reasons, sources, and unresolved questions.
- **Playbooks:** repeatable ways of working and acceptance criteria.
- **Vendor notes:** public discovery facts and outstanding access requirements, not invented contracts.
- **Working notes:** proposals that have not been adopted.
- **Run reports:** traceable AI output, not automatic company policy.

Operational accounts, meetings, approvals, employee access and audit events live in Astra's database. The database is authoritative for action state. Secrets stay outside the vault and Git.

## How an AI run uses memory

Astra reads current approved-context folders at the start of each assignment. Company direction and decisions are included first; related notes are selected with local keyword relevance. The job records which notes were included. Working notes and run reports are excluded from automatic retrieval so an agent cannot promote its own output into company authority.

To adopt a lesson, review its evidence and explicitly update the relevant playbook or decision. Astra's editor saves the previous note into local history and rejects stale edits if Obsidian has changed the file in the meantime. Direct edits in Obsidian are visible to the next run, but are not individually versioned by Astra.

This is shared team knowledge, not a place for patient records, private employee evaluations, passwords, or tokens. A multi-employee vault must gain folder-level access controls before confidential departmental notes are introduced.
