# App delivery

Product Planner defines a concrete workflow, boundaries and acceptance evidence. Software Builder works only in an explicitly assigned isolated project checkout and produces a diff plus test results. QA (Quality Assurance) independently exercises the changed behavior and regression risks, records reproducible failures, and separates passing tests from unverified live behavior.

Builder and tester use separate sessions. Neither can mark its own changes released. Production deployment and merge rights are separately configured. Until a project workspace is selected, these agents can plan and review supplied material but do not have arbitrary machine access.
