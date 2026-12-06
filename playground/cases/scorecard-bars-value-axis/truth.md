# Horizontal bar chart of depots against a percentage axis, coloured by target status

- **Stresses:** bars in text rows whose value is only their length against a numeric axis; status only as colour, keyed by a legend; no value labels
- **Families:** vector-meaning
- **Status:** ok

One Letter page from **Lakeshore Transit — Monthly Service Report, March 2026**: heading
**On-time performance by depot**, a legend (Met target, Below target), a horizontal bar chart with one bar per depot starting at 0, an axis
`0% 20% 40% 60% 80% 100%` under it and a dashed target line at 90%. No value is printed on the chart.

| Depot | On-time | Status (colour only) |
| --- | ---: | --- |
| Northgate | 94% | Met target |
| Riverside | 87% | Below target |
| Eastfield | 91% | Met target |
| Harbour Road | 78% | Below target |
| Westmoor | 96% | Met target |
| Station Park | 83% | Below target |

## Questions an agent should be able to answer

1. Which depots missed the target? — Riverside, Harbour Road, Station Park (colour only)
2. What was Harbour Road's on-time rate? — 78% (bar length only)
3. Which depot did best? — Westmoor (bar length only)

**Current reading (ok — status read, values recovered through a warning):** `### Bars in rows` lists
the six bars with their depot, colour and legend name, so question 1 is answered from the text. The axis
is numeric (tick labels at points, not cells), so no start or end is given — nothing is estimated from
the bar lengths — and `text_row_vector_bars` says the axis was not read and names the region to render
for questions 2 and 3.
