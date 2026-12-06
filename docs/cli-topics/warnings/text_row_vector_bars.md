---
code: text_row_vector_bars
availability: needs `--layout`; uses the internal fill colours of vector paths
summary: Coloured bars stacked in text rows (a Gantt schedule or a bar chart) show values the text does not have.
---

It fires on at least four same-height coloured bars stacked in text rows, with no text inside them and varying in start and length (a Gantt schedule) or in length from one start (a bar chart): the text has the row labels, not the dates, durations, values or status the bars show. The message names a region (the rows, plus the scale or legend just above and below) to `--render-region`. The same bars are listed under `layout.rowBars` (Markdown `### Bars in rows`): each bar's row text, its fill colour and the legend name keyed to it, and, where an evenly spaced row of non-numeric labels (week starts, months) runs along the bars, the label over its first and last stretch; the message then says the list is there, and whether the axis was read (see `pdfvision docs visual`).

**Limits:** filled, non-white bars only: stroked form boxes, rules and underlines thinner than 3 pt, bars holding text (shaded rows, labelled boxes), bars of mixed heights or scattered down the page (flowchart arrows), and bars past all text (margin decoration) do not count; not emitted when `dense_vector_graphics` fired. Side lines, arrows between text boxes and vertical column charts are not covered.

**Next step:** read `### Bars in rows` for which bar is which colour, legend status and axis span; render the region the message names for a day inside a column, anything else the drawing shows (progress strips, milestones, a today line), and start and length when no axis was read.
