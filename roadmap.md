# Roadmap

- [x] Add resident-specific observation logging through shared kitchen state.
- [x] Add validated observation editing with saved prior versions and review history.
- [x] Add observation history viewing and search with useful empty states.
- [x] Test reducer/history/search rules and verify the complete resident log flow in the preview.
- [x] Verify selected-entry navigation, expandable same-day logs and resident history.
- [x] Reorganize observation actions and use consistent follow-up status labels.
- [x] Return from full resident history to the selected observation and remove redundant heading dividers; verify navigation and layout.
- [x] Clarify entry change history and surface unresolved follow-ups on resident lists and profiles; test and verify navigation.
- [x] Standardize approval, follow-up and acknowledgment labels without changing decisions.
- [x] Clarify observation navigation and place entry changes in a secondary menu.
- [x] Verify populated review flows, mobile layout and existing behavior tests.
- [x] Verify follow-up ownership, due dates, resolution notes and shared saving.
- [x] Verify order stages and receipt-only stock changes.
- [x] Finish actionable empty states and consistent page controls.
- [x] Check desktop/mobile layouts, run regression tests and save all changes.
- [x] Add confirmations and Undo for risky changes; verify in the preview.
- [x] Accessibility pass: readable status text, visible keyboard focus, skip link, headings; automated check clean on all main pages.
- [ ] Inventory Agent tests (21) fail because the agent still reads shortages from a source that no longer lists them; waits on the owner's decision to rewire it to the Stock alert forecast.
