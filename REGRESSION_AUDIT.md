# Dark Sky 6.0.8 — Chart Table Regression Gates

## Captain visual / interaction
- Exactly one visible "Charting the Future Fleet" treatment in the main room.
- No live First Mate card overlays the painted Signals region.
- Captain Intelligence remains live on the right.
- Captain's Desk is fully visible on iPad landscape and grouped Command / Build / Explore.
- Active desk routes resolve to real runtime targets.
- Future station remains visible and intentionally reports FUTURE.
- Missing targets downgrade to UNAVAILABLE.
- Return to Engine remains main-room only; Captain subviews retain Return to Quarters.

## Preserved contracts
- Project Admin fleet PIN: [retired PIN omitted]
- Black Flag Engine PIN: [retired PIN omitted]
- Captain's Quarters PIN: [retired PIN omitted]
- Client Preview PIN: unique per invite
- Client Preview pre-paint isolation preserved
- Test/private-preview real-world contact blocking preserved
- Project isolation preserved


## 6.2.0 Admiral Watch additions

- Runtime readiness gate performs read-only authentication checks (`recordFailure:false`).
- Project Admin [retired PIN omitted] is checked across every current project.
- Client Preview generated code is checked against authority credentials.
- Canonical Project ID uniqueness and order isolation consistency are checked.
- Fleet external-contact guard and Client Preview pre-paint bulkhead are checked.
- Deployment manifest/runtime version agreement is checked.
- Recovery export is explicit and never auto-restores or mutates live state.


## 6.5.0 Flag Bridge
- [ ] Captain first-entry ceremony completes and controls unlock after ~4.5s.
- [ ] Repeat Captain entry completes in ~1.1s.
- [ ] Captain room has no primary vertical overflow on iPad landscape.
- [ ] Admiral Gate ceremony is longer than 6.3.0 and remains skippable via reduced motion.
- [ ] Admiral Ceremonial Mode shows cinematic graphics; Professional Mode removes them.
- [ ] Visual Forge can stage an Admiral ceremonial image without changing PIN/rank/readiness.
- [ ] Project Admin [retired PIN omitted], Engine [retired PIN omitted], Captain [retired PIN omitted], Admiral [retired PIN omitted] temporary contract remain intact.
