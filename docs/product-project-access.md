# Product project access

Meta Clinic is the main product. Astra Company OS is the internal company tool.

Sage (Product Planner) and Forge (Software Builder) can receive an explicitly selected project with a normal assignment. The default in the assignment form is Meta Clinic. The server permits this only for founder, manager and builder roles. It reads a bounded snapshot of committed, allowlisted source and repository instructions. Uncommitted work, runtime files, credentials and database files are excluded. A follow-up keeps the same project. A normal assignment provides analysis and proposals, not file execution.

To build a change, select the project in **Make the company work better**. The existing founder mandate routes discovery, plan review, isolated building, testing and final review. The selected project is fixed on the case; model output cannot change it. Meta Clinic resolves to the sibling `meta_clinic` repository. Each build gets a separate worktree and branch in that repository. Existing cases and periodic internal-tool scans remain Astra cases. Reviewed changes require the existing founder merge action; a dirty destination checkout prevents merging.

Meta Clinic frontend checks run its tests, formatting, build and dependency audit. Backend changes can be prepared, but stay blocked from acceptance until a separately isolated synthetic test database is provided. No clinic database or production service is connected by this feature. Missing dependencies and failed checks are recorded as failures, never success. This is not a deployment connection.

The OpenClaw subscription and model policies are unchanged. Source-backed assignments disable agent tools; only the server's bounded improvement executor writes files.
