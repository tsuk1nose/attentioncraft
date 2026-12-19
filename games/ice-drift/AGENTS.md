# Ice Drift

- Track coordinates are metres forward and lateral offset from the centre. Keep steering continuous. Lane numbers only describe obstacle placement.
- Keep collision and generation in src/run.ts and presentation in src/world.ts. Check keyboard, mouse and relative touch dragging.
- src/records.ts is also imported by the Worker. Keep it browser-independent. Bumping the version resets this game's version record.
