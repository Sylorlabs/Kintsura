# W7 spacing audit

Measured at 1:1 on the 2x renders. All values are in points, taken from ink bounding boxes (2 px = 1 pt). The renders are `out/review/api/dark.png` (`zagapp still … 0 1 1 2`, commit bb6ebed) and `out/gallery/kit-gallery.png` (`./kit/tests/run.sh`). The measurement scripts are `out/review/api/png.py` (a zlib PNG decoder, no PIL) and `meas.py`.

Line numbers are as of commit bb6ebed (demo/centre.syl is being edited concurrently). **Intended** means the token the code is reaching for: the 4 pt grid in centre.syl's S1..S12, or symmetric padding.

## Control Centre (`demo/centre.syl`, `ui/kit.syl`)

| # | What | Where | Measured | Intended |
|---|---|---|---|---|
| C1 | The Now Playing text block sits off-centre against the 88 pt artwork. Line gaps are hand-picked: 9 / 8.5 / 17.5. | centre.syl:495-497 (`ny + 38/60/80`), :500 (`- 6.0`) | top inset 8, bottom 1.5 | 0/0 (top-aligned) or 4.75/4.75 (centred); one line gap token |
| C2 | The forward glyph stops short of the card's content edge. It does not line up with `-2:26` directly below it, and the card's right padding reads 23 against 20 on the left. | centre.syl:522 (`tr - 12.0`) | right inset 23; misaligned by 2.5 | S5 = 20, flush with `-2:26` |
| C3 | Transport spacing is asymmetric. | centre.syl:517, :523 (`tr - 58`, `pcx - 46`) | back→disc 15, disc→fwd 17 | equal, S4 = 16 |
| C4 | Device-row icon inset and icon→text gap are off the grid. | centre.syl:804 (`row_x() + 14.0`), :803 (lead `60.0`) | inset 14, gap 14 | inset S4 = 16, gap S3 = 12 (keeps text at 60) |
| C5 | Row trailing edge: chevron inset 17 against the icon's 14 on the left. The trail→chevron gap is 13. | ui/kit.syl:840 (`w - 36.0`), :842 (`w - 20.0`) | 17 / 14; gap 13 | S4 = 16 both sides; gap S2 = 8 |
| C6 | Sync dot→text gap is off the grid. The status line hangs 9 pt above the title baseline. | centre.syl:470-471 (`sx - 10.0`, r `3.5`, `- 9.0`) | gap 6.5 | S2 = 8; share the title's baseline or cap line by rule |
| C7 | Slider end glyphs are asymmetric. Brightness glyph→track gaps are 12 on the left and 8 on the right; the left glyph sits 2 pt in from the column, the right one is flush. Sound gaps are 14 and 7.5, and the right glyph ends 3.5 pt short of the column. | centre.syl:882-883, :892-893 (`+ 8.0` / `- 9.0`), :161 (`slider_inset 26`) | 12/8, 14/7.5 | equal glyph slots (24) at both edges, gap S2 = 8 both sides |
| C8 | Switch-group insets differ: the icon sits 19 from the left, the switch 14 from the right. | centre.syl:917-918 (`+ 25.0`), ui/kit.syl:624 (`- 14.0`) | 19 / 14 | S4 = 16 / 16 |
| C9 | The two sibling surfaces use different content padding: window 32, panel 24. | centre.syl:102 (`col_x`), :134 (`content_x`) | 32 vs 24 | one surface-padding token |
| C10 | Apply is 34 tall and its gaps above and below are 23 (centred in leftover space). The segmented control is 36. | centre.syl:155-158, :143 | 34 h, 23 gaps; 36 h | button 44 (or a declared desktop minimum); gaps from tokens |
| C11 | Hairline insets differ: the footer rule spans the full column, the switch rule starts at the label column (48), device rules at 60. | centre.syl:926 vs :907, :537 | 0 / 48 / 60 | one rule: separators start at the text column |
| C12 | The panel's vertical rhythm on visible ink is uneven, because slider_row carries hidden insets (label baseline `y + 15`, track `y + 32`). | ui/kit.syl:667, :675; centre.syl:145-149 | seg→label 35.5, knob→label 18, knob→group 34, group→rule 32 | 32 between sections, 12 inside |
| C13 | Dock running dots sit 3 pt from the shelf edge, inside its 5 pt bevel, and 1 pt below the pad's centre. | centre.syl:1007 (`- 5.0`) | 3 from edge | centred in the 12 pt pad (y = 690) |
| C14 | Dock corners are not concentric: shelf r 26 − pad 12 = 14, but icons are r 11.6. | centre.syl:985 (`26.0`), :1018 (`0.2237`) | 11.6 | 14 (or a squircle rule stated once) |
| C15 | Every label is centred with a per-font constant (`y + h * 0.5 + 5.5`), repeated 8×. It is right today (cap centre within 0.25 pt) but breaks on any type change. | ui/kit.syl:620, :730, :788, :817, :840; centre.syl:743 | — | centre by font cap height, in the component |

## Kit gallery (`kit/demo/gallery.syl`, `kit/kit.syl`)

| # | What | Where | Measured | Intended |
|---|---|---|---|---|
| K1 | Three section-label indents: `gal_head` x+4, `k_section` header x+16, field label x+2. The right column jogs 12 pt between "GROUPED INSET SECTION" and "CHAT". | gallery.syl:12, kit.syl:1444, kit.syl:1544 | 552.5 vs 540.5 | one indent (0 or S4) |
| K2 | Column tops are misaligned: left header cap 93.5, right header cap 102. | gallery.syl:12 (`y + 14`) vs kit.syl:1444 (`y + 22`) | 8.5 apart | same baseline |
| K3 | The icon grid gap is 6 (stride 50, tile 44). Eight columns fill 394 of 440, leaving 46 pt ragged on the right. | gallery.syl:65-70 | 6; 46 unused | S2 = 8, or justify/fit columns |
| K4 | Button width (440−16)/3 = 141.33 gives fractional edges, so the hairlines are soft at 2x. | gallery.syl:32 | 141.33 | snapped widths (layout rounds to the device pixel) |
| K5 | Section gaps vary: 12 / 16 / 20 / 24 (`+ 12`, `+ 20`, `y + 64` after a 48-tall control, `+ 16`, `y + 24`). | gallery.syl:46-114 | 12–24 | one section gap (S8 = 32) |
| K6 | The icon buttons → avatars → ring row is hand-placed. | gallery.syl:103-110 (`x2 + 52/104/156/236/284/332/400`) | gaps 8 / 18 / 12 / 38 | one gap (hstack) |
| K7 | Four spacing systems coexist: kit `SP_*` (8 values), kit `FLEX_*` × density (3/4 and 5/4 give off-grid 5/15/25 pt), core/tokens.syl, and centre.syl `S1..S12` (no S7/S9-S11). `kit/kit.syl` uses `SP_*` **0 times**; 312 lines carry raw ≥2-digit numbers. | kit/tokens.syl:166-210, kit/kit.syl | — | one `Space` enum |

## Raw-number inventory

The original W7 prototype produced these counts. Its Sylor replacement is `tools/sylor/legacy_lint.syl`.

| File | Z001 raw float | Z003 raw colour | Z004 direct draw call |
|---|---|---|---|
| demo/centre.syl | 689 | 60 | 95 |
| ui/kit.syl | 264 | 31 | 29 |
| kit/demo/gallery.syl | 38 (+ integer coordinates; the prototype only flags floats) | 12 | 0 |

Off-token **layout** numbers in demo/centre.syl, by line:

- **Frames:** 94-97 (window 40/40/648/560), 131 (`panel_w 352`), 173 (`dock_icon 52`).
- **Header and section baselines:** 110 (`+84`), 111 (`+108`), 114 (`+132`), 115 (`np_h 128`), 130 (`-46`), 140 (`+46`), 141 (`+86`), 142 (`+98`).
- **Control sizes:** 89-90 (`ROW_LIST 56`, `ROW_CTRL 48`), 143 (`seg_h 36`), 148 (`toggle_h 52`), 155-156 (Apply 34/108), 161 (`slider_inset 26`).
- **Window chrome:** 459-461 (traffic lights at 22/42/62, r 6), 470-471 (status: 10/13.5/3.5/9).
- **Now Playing:**
  - 481 (±1 border), 495-497 (`+38/+60/+80`), 500 (`-6`), 505 (`+4.5`)
  - scrubber geometry 510-512 (1.5/3/4.5/9)
  - transport 516-523 (54/58/21/42/12/46)
- **Separators:** 537 (`+60`), 907 (`+48`).
- **Segmented:** 677 (`inset 3`), 743 (`+5.5`), 759-760 (`-14/+5`).
- **Device rows:** 803-804 (`60`, `+14`, `+12`).
- **Sliders:** 865 (`gcy 35`), 882-893 (`+8/-9`).
- **Switch group:** 909/913 (lead 48), 917-918 (`+25`).
- **Footer:** 936 (`+5`), 945 (`20` icon lead), 947 (`+6`).
- **Dock:** 967 (hover zone 24), 985 (shelf r 26), 1007 (dot `-5`, r 2).

ui/kit.syl:

- 580 (lift 6/3)
- 618 and 833 (hover inset 4/8, r 10)
- 620, 730, 788, 817 and 840 (`+5.5`)
- 622-624 (switch 42/26, inset 14), 639 (knob 22)
- 663 (hit slop 8/16), 667 (`+15`), 671 (knob r 11), 675 (`+32`)
- 717 (r 10), 771 (r 12)
- 839 (`+15`), 840 (`-36`), 842 (`-20`), 844-845 (chevron 2.5/4.5)

Every entry above disappears under the W7 API (docs/w7/API.md): components own their metrics, and app code can only name tokens.
