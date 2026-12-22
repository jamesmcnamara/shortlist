---
target: theatre page (Jaurels example)
total_score: 23
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
target_identity: "file:/Users/james/projects/shortlist/app/components/Theatre.tsx"
target_fingerprint: "sha256:633e4dca341c040a4cf85efaa0d7ee8168cd35f3c5ce48b8888341bb290f1877"
target_path: /Users/james/projects/shortlist/app/components/Theatre.tsx
timestamp: 2026-12-15T22-53-36Z
slug: app-components-theatre-tsx
---
Method: dual-agent (A: `4c1452d9-4967-4d35-9707-24f243956dfb` · B: `735bb520-3b65-4caa-b2f3-9c477c35d5ac`)

**Jaurels feels generic at the list level, not the film level.** Warm paper, bold Helvetica, and the open poster grid are working. What feels interchangeable is the opening: a name, a subtitle, Sort, Filter, and a wall of equally weighted posters. It tells me whose list it is, but not *why these films are on it*. In the film detail, “Nominated by Laurel” and her jokey note do more to make Jaurels feel like a friends’ screening room than the whole header does.

**Keep** the unboxed grid, quiet palette, and practical film details. Runtime, where to watch, and a friend’s own words make for a useful decision screen. The grid also reflows without page-level horizontal overflow at all four Fold reference sizes.

| Priority | What I’d change |
|---|---|
| **P2 · Give Jaurels a point of view** | Start with one compact nomination note and its author beside the film it belongs to. Leave the grid intact. Use “Next up” only if someone actually picked it; don’t present the first numbered poster as a recommendation. `/impeccable layout` |
| **P1 · Don’t strand guests in an empty list** | Signed out, “My nominations” turns 71 films into zero. Omit or explain account-dependent filters and offer **Clear filters** right in the empty state. `/impeccable harden` |
| **P2 · Make closed landscape useful** | At 752 × 476, the dock starts around y=403 and no first-row title or year is visible on landing. Trim the header’s vertical space in short viewports, not the already-small tap targets. `/impeccable adapt` |
| **P2 · Make titles and sort easier to find** | Several long titles truncate, dock Search goes elsewhere, and choosing “Shortest first” leaves the closed button saying “Sort by.” Show the selected sort, give titles room to wrap where practical, and make any list-specific search explicit: **Find in Jaurels**. `/impeccable clarify` |

**How it feels to use:** The first screen is easy to scan, but Sort has 12 flat options. A returning friend can reorder by runtime, then has to remember which sort is active. A first-time guest may read the dock’s unlabeled plus as “add to Jaurels” when it means “New shortlist.” A one-handed Fold user in closed landscape has to scroll before reading a film title. The high point is finding the nomination note; the low point is an empty list with no obvious way back. **Watched** is useful but easy to miss at the bottom.

**Design health: 23/40 (acceptable)** — judged from the signed-out experience.

| Heuristic | /4 | Main finding |
|---|---:|---|
| System status | 2 | Filter count persists; selected sort doesn’t. |
| Real-world language | 3 | “Shortest first” helps; “Net return” needs context. |
| User control | 3 | Film detail is easy to close; empty results have no reset. |
| Consistency | 3 | Sort closes on selection; Filter stays open. |
| Error prevention | 2 | A guest can select “My nominations.” |
| Recognition | 2 | Posters help; clipped titles and icon-only navigation don’t. |
| Efficiency | 2 | Sort and Compare help; there’s no guest title lookup within the list. |
| Minimalism | 3 | Artwork leads, but the header takes too much of a short viewport. |
| Error recovery | 2 | The empty state gives no direct way back. |
| Contextual help | 1 | No cues for guest-only limits or what the poster numbers mean. |

**Detector:** 0 source findings. The live overlay in the **[Human]** canvas flags two intentional choices in `app/globals.css`: Helvetica and the warm paper palette. Neither explains the generic feeling. The visual review used fresh signed-out Chrome at the four reference sizes; it didn’t cover signed-in controls or a physical Fold.
