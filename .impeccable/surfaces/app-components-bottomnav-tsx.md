---
version: 1
slug: "app-components-bottomnav-tsx"
primary_target: "app/components/BottomNav.tsx"
related_targets: ["app/components/BottomNav.module.css","app/layout.tsx"]
---

# Bottom navigation

Mode: Operate. Extend the existing application; preserve its headers, menus, content, and navigation destinations. Show five icon-only actions at all screen sizes, outside authentication pages.

## Direction contract

THESIS: Put the five everyday destinations within thumb reach without adding another row of text or changing the app's visual identity.

OWN-WORLD: Warm Paper, Charcoal Ink, Cinema Blue, Helvetica, quiet outlined icons, and a solid blue circled plus. Inherit existing tokens.

STORY: Search, open personal theatres, create a shortlist, return to the designated watchlist, or browse Oscars. Personal destinations respect the signed-in user; signed-out visitors go to sign-in.

FIRST VIEWPORT: A full-width fixed Blue Wash bottom bar stands apart from the Warm Paper canvas with a quiet top border. Five equal targets sit in a centered, width-limited row. The circled plus anchors the middle; the current destination uses the deeper Blue Mist fill. Reserve content and safe-area clearance, and move comparison actions above the bar. No entrance animation; feedback uses immediate hover, focus, and current-page states.

FORM: Precisely specified local extension; no concept roll. seed: none (unavailable).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
