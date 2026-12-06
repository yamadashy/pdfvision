# Survey page with two charts exported from an office suite

- **Stresses:** every bar of a series painted as one path of several rectangles; 100% stacked bars with two labels set above the bar on leader lines; a column chart overlaying two measures, its legend naming each service twice
- **Families:** vector-meaning
- **Status:** ok
- **Showcase:** Each series is one path of many rectangles, so its box spans every bar; two stacked labels sit outside their segments, and the column chart names each colour pair with the same service names, so no name tells its bars apart.

One Letter page: a heading, an intro paragraph and two charts, each in a rounded panel.

**Main way people read news online, 2015 and 2025**: 100% stacked horizontal bars, segments in legend
order. Social media and Newsletter in 2015 are labelled above the bar on leader
lines; Publisher site in 2015 carries no label.

| Year | Aggregator app | Social media | Newsletter | Printed paper | Publisher site | None of these |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2015 | 30.4% | 3.1% | 2.2% | 50.6% | (2.0%, unlabelled) | 11.7% |
| 2025 | 44.9% | 18.2% | 6.8% | 14.1% | 6.5% | 9.5% |

**Podcast and newsletter use by age**: grouped columns. For each service a pale bar is the share who used it
in the past week (reach) and a dark bar inside it the share who used it for news. The legend has two rows,
"Reach" and "Used for news", each naming both services.

| Age | Podcasts reach | Podcasts for news | Newsletters reach | Newsletters for news |
| --- | ---: | ---: | ---: | ---: |
| 18-29 | 61% | 27% | 33% | 19% |
| 30-44 | 54% | 22% | 47% | 30% |
| 45-59 | 38% | 15% | 52% | 34% |
| 60+ | 21% | 8% | 44% | 29% |

## Questions an agent should be able to answer

1. What share of people mainly read news through an aggregator app in 2025? — 44.9%
2. Which source was the main one for most people in 2015? — Printed paper (50.6%)
3. What share of 2015 readers mainly used social media? — 3.1%
4. What share of 30-44 year olds used newsletters for news? — 30%
5. In which age group do podcasts reach the most people? — 18-29 (61%)

How the current read does: `### Chart values` reads the stacked chart's labelled segments
(`| Aggregator app | 30.4% | 44.9% |`, `| Printed paper | 50.6% | 14.1% |`), which answers
questions 1 and 2. The two callout labels stand above the bar, off their segments, so they are not
paired and the chart is named by `vector_chart_labels` with its panel for question 3. The column
chart's legend names Podcasts and Newsletters twice, so no colour has a name of its own: nothing is
paired, and `vector_chart_labels` names its panel instead; questions 4 and 5 need that render.
