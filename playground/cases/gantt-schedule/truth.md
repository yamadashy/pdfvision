# Gantt project schedule with status-coloured bars and a today line

- **Stresses:** task table whose right half is a week grid; durations, forecast slip, status, progress, milestones, today line and dependencies exist only as vector shapes
- **Families:** vector-meaning, tables
- **Status:** ok

One Letter landscape page: **Cobalt Ridge Health — Patient Portal Relaunch — Project Schedule**, Project manager: Renata Solis, Schedule v7.
Footer `Cobalt Ridge Health  |  PMO  |  Internal` and `Page 1 of 1`.

The left half is a table (ID, Task, Owner, Plan start, Plan end). The right half is a timescale of
16 week columns headed by month (Sep–Dec 2026) and week-start date (9/7 … 12/21).
Everything in the last column below exists **only as shapes**: bar extent, colour, progress strip,
◆ milestones, a dashed red vertical **Today** line (no date printed on it), and dependency arrows.
The legend at the bottom explains the colours: Done, On track, At risk, Late, plus Progress, Milestone, Today and Dependency.

| ID | Task | Owner | Plan start | Plan end | Bar (shapes only) |
| --- | --- | --- | --- | --- | --- |
| **1** | **Discovery** | | | | summary bar Sep 7–Sep 25 |
| 1.1 | Stakeholder interviews | P. Nair | 9/7/26 | 9/18/26 | Sep 7–Sep 18, Done, 100% done |
| 1.2 | Current-state audit | J. Brandt | 9/14/26 | 9/25/26 | Sep 14–Sep 25, Done, 100% done |
| 1.3 | Requirements sign-off | R. Solis | 9/25/26 | 9/25/26 | ◆ milestone, Done |
| **2** | **Design** | | | | summary bar Sep 21–Oct 23 |
| 2.1 | UX wireframes | M. Lindqvist | 9/21/26 | 10/9/26 | Sep 21–Oct 9, Done, 100% done |
| 2.2 | Visual design system | A. Tanaka | 9/28/26 | 10/23/26 | Sep 28–Oct 23, Done, 100% done |
| 2.3 | Design review | R. Solis | 10/23/26 | 10/23/26 | ◆ milestone, Done |
| **3** | **Build** | | | | summary bar Oct 5–Nov 27 |
| 3.1 | API integration | D. Okafor | 10/12/26 | 11/20/26 | Oct 12–Nov 20, On track, 50% done |
| 3.2 | Data migration | S. Kowalski | 10/5/26 | 10/30/26 | Oct 5–Nov 13, Late, 40% done |
| 3.3 | Secure messaging module | L. Haddad | 10/19/26 | 11/27/26 | Oct 19–Nov 27, At risk, 15% done |
| 3.4 | Appointment scheduling | D. Okafor | 10/26/26 | 11/27/26 | Oct 26–Nov 27, On track, 10% done |
| 3.5 | Accessibility audit | A. Tanaka | 11/9/26 | 11/20/26 | Nov 9–Nov 20, On track, 0% done |
| **4** | **Test & launch** | | | | summary bar Nov 23–Dec 25 |
| 4.1 | QA regression | QA team | 11/23/26 | 12/4/26 | Nov 23–Dec 4, On track, 0% done |
| 4.2 | Penetration test | Vendor (TBD) |  |  | Nov 30–Dec 11, At risk, 0% done |
| 4.3 | User acceptance testing | J. Brandt | 12/7/26 | 12/18/26 | Dec 7–Dec 18, On track, 0% done |
| 4.4 | Go-live | R. Solis | 12/18/26 | 12/18/26 | ◆ milestone, On track |
| 4.5 | Hypercare | Support |  |  | Dec 21–Dec 25, On track, 0% done |

Two tasks (Penetration test, Hypercare) have blank date cells; their schedule is the bar alone. **Data migration** is
planned to end 10/30/26 (text), but its red bar now runs to
Nov 13 — the slip is visible only on the timescale.

The Today line falls on Wednesday Oct 28 (week of 10/26), three working
days after the Design review milestone (Oct 23) and seven weeks before Go-live
(Dec 18).

Dependency arrows (finish → start): Requirements sign-off → UX wireframes; Design review → Appointment scheduling; API integration → QA regression; QA regression → User acceptance testing; User acceptance testing → Go-live.

## Questions an agent should be able to answer

1. Which tasks are under way in the week of 11/9? — API integration, Data migration, Secure messaging module, Appointment scheduling, Accessibility audit (bars only; Data migration's plan dates say it ended earlier)
2. Which task is late, and which are at risk? — late: Data migration; at risk: Secure messaging module, Penetration test (colour only)
3. Where does the Today line fall relative to the Design review milestone? — just after it: the milestone is on Oct 23, Today is in the following week (Wed Oct 28)
4. When is Data migration now expected to finish? — Nov 13, two weeks after its planned Oct 30 (bar only)
5. What has to finish before QA regression can start? — API integration (dependency arrow only)

**Current reading (ok — recovered through a warning):** the text alone answers the bar-only
questions wrongly or not at all, as listed below, but the page now carries
`text_row_vector_bars` (issue #265): 13 filled bars sit in the task rows with no text inside them,
the native text has only the row labels and printed values, and the next step is a render of the
rows, the timescale and the legend (`--render-region 23,75.03,743.69,430.36`), which shows every bar, its
colour, the dependency arrows and the Today line. Without that render:

- Question 1 is answered from the plan dates, which drop Data migration (`10/5/26 | 10/30/26`)
  from the week of 11/9; its forecast bar runs through it.
- Question 2: no status appears anywhere in the text; the legend (`Done / On track / At risk / Late`)
  is printed with nothing to attach it to.
- Question 4 is answered wrongly as the plan end `10/30/26`.
- Question 5: the dependency arrows are not read (they join bars, not boxes of text), but
  `vector_connectors_unresolved` (#322) counts them — 6 arrows: the five links and the legend's
  sample — and names their region to render; without that render an agent can only guess from dates.
- Question 3 cannot be answered from the text: `Today` is printed with the legend after the task
  list, with nothing tying it to a date (it used to fall, by luck of the stream order, between the
  week headers `10/26` and `11/2`).

The layout table (`Table 1 (21 rows × 5 columns)`) now holds every phase and task row through
4.5, the tasks without dates included (`4.2 | Penetration test | Vendor (TBD)`), so the plan dates
can be read per task; fixed in #262, before which it stopped after row 3.5 with no note. Its header
row reads `ID | Task | Owner | Plan start | Plan end` (#253: the last two labels, one line in the
page text, are split at the date columns under them; they used to share one cell, leaving the
end-date column unnamed). The page body reads the task grid row by row (`1.1` / `Stakeholder interviews` / `P. Nair` /
`9/7/26` / `9/18/26`), the tasks without dates included (`4.2` / `Penetration test` / `Vendor (TBD)`),
so each task keeps its own dates there too; it used to give the Plan start / Plan end values as
two column lists that skipped the blank cells, so aligning them by position shifted the dates of
every task after QA regression.
