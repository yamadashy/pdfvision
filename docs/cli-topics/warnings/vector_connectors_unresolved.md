---
code: vector_connectors_unresolved
availability: needs `--layout` (always on in `read_pdf`); reads the internal path shapes of the page
summary: Arrows are drawn on the page that could not be tied to two boxes of text, so `layout.connections` leaves them out.
---

`layout.connections` lists an arrow only when its two ends touch two different boxes of text (`pdfvision docs visual`). This warning counts the arrows drawn on the page that did not resolve that way, so a page whose arrows were dropped does not read as if it had none:

- a stroked line (or segments joined end to end) with a small filled triangular head at one end, where an end meets no text (an arrow between two Gantt bars, a callout into a figure), runs through another box, or branches off another line;
- a block arrow: a filled seven-point outline, a shaft of even width with wider shoulders tapering to a tip (an arrow joining two columns of a slide), which is never resolved.

pdfvision does not guess where these arrows start or end. The message gives the count and one region to `--render-region`: every such arrow with a margin round it, a block arrow reaching past both its ends to what it joins.

**Limits:** a line headed at both ends that did not resolve is taken for a dimension line and not counted; curved connectors, open-V or stroked heads, double-headed block arrows and chevrons are not counted; a lone triangle with no line (a bullet, a play icon) is not an arrow. Not emitted when the page's paths were truncated or hold too many lines to read, since which arrows resolved is then unknown.

**Next step:** when the answer depends on what leads to what, render the region the message names and read the arrows from the image.
