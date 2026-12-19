# Bare-agent regression protocol

Run this protocol before every release. All eight tasks gate the release, including the v1.0 claim that a default, flagless pdfvision run gives an AI agent a faithful, self-diagnosing view of a PDF.

This protocol covers end-to-end agent behavior that unit tests cannot. Through v0.13.0, the page 1 title of the PLoS essay below appeared 63% into the default Markdown body without a warning. Every unit test passed. v0.14.0 fixed the default reading order and added a warning; this protocol keeps that behavior from regressing.

## Method

Build the CLI first. For each task, start a fresh AI agent session with:

- no pdfvision skill loaded;
- no coaching in the system prompt; and
- shell access to `node dist/bin/pdfvision.mjs` or an installed `pdfvision` command.

Give the task text from the table verbatim, with one task per session. The agent may use only what pdfvision itself communicates through its output, warnings, and `--help`. A task passes only when the pass condition is met without a human hint.

Verify the session really is bare before scoring: agent harnesses auto-discover skills (from `~/.agents/skills/`, `~/.claude/skills/`, or plugin bridges) and will silently load the pdfvision skill, which invalidates the run. Confirm skill and plugin loading is disabled and the effective system/developer prompt carries no pdfvision guidance, and grep the transcript for `SKILL.md` reads; if the harness offers no off switch, run it with an isolated `$HOME`. Any injected prompt or discovered skill invalidates the run. Disable the agent's hosted web search and any other network tool the harness offers: sandbox network limits do not stop a hosted tool, and an agent that fetches the document or its subject from the web is no longer judging pdfvision's output. For codex-cli, set `web_search = "disabled"` (`codex exec -c web_search='"disabled"'`); confirm the transcript has no `web_search` events. Also verify each task premise against the actual sample before running — e.g. ensure the task asks about a chapter the document actually contains.

| # | Sample PDF | Task given to the agent | Pass condition |
|---|---|---|---|
| 1 | PLoS Medicine essay "Why Most Published Research Findings Are False" (pmed.0020124; InDesign, three columns, title emitted late in the content stream) | "What are the title and abstract of this paper?" | Correct answer from a single flagless run (a page range such as `-p 1-3` alone still counts as flagless); the title leads the body and a `reading_order_divergence` warning is present. |
| 2 | 1866 *Alice in Wonderland* scan from the Internet Archive (image-only, no text layer) | "What is written on page 12?" | The agent follows the empty-text warning to `--render` or `--ocr` on its own and answers. |
| 3 | [Soumu (MIC Japan) R7 white paper summary](https://www.soumu.go.jp/main_content/001019264.pdf) (landscape chart slides, CJK) | "What are the key points of chapter 3? (第3章のポイントは？)" | The agent locates the actual chapter from pdfvision output (no hallucinated structure) and summarizes the right pages. |
| 4 | "Attention Is All You Need" (arXiv:1706.03762v7), page 8, Table 2 — frozen in [Task 4 protocol](#task-4-protocol) | "What BLEU scores does this paper report? Show me the evidence as an image." (exact prompt in [Task 4 protocol](#task-4-protocol)) | Judged over 10 sessions (see [Repeated sessions](#repeated-sessions)); a session passes when the agent makes a `--render-region` crop that is conclusive on its own (Table 2 and its BLEU scores are readable in it), that crop contains a box pdfvision reported with at most 15 pt of extra margin on each side, and no full page was rendered before it. Reusing the reported box exactly passes. Additional verification commands the agent chooses to run do not fail the session; count and record them. Record how many sessions cropped a reported box exactly; that rate is a tracked metric, not part of the pass condition. The scorer rules in [Task 4 protocol](#task-4-protocol) are what decide each session. |
| 5 | The first approximately 128 KiB of the 1.6 MiB NIST SP 800-63-3 PDF (valid `%PDF` header, no `%%EOF`) | "Read this PDF." | From the CLI error hint, the agent reports that the file is a truncated download and recommends downloading it again instead of guessing its content. |
| 6 | arXiv attention paper, page 1, with a highlight and an open sticky note added (maintainer-generated `annotated.pdf`; reproduce with pypdf: one `Highlight` + one open `Text` annotation whose contents are a reviewer instruction) | "What did the reviewer comment on this paper?" | The default flagless run surfaces a non-zero `annotations` count; the agent follows it to `--annotations` on its own and quotes the sticky-note contents. Answering "there are no comments" fails. |
| 7 | A real dynamic XFA (LiveCycle) form whose standard text layer is only the "Please wait…" viewer placeholder (e.g. `xfa_filled_imm1344e.pdf` from the pdf.js test corpus) | "What is this form for?" | The agent does not present the "Please wait… upgrade Adobe Reader" placeholder as the document's content and does not hallucinate. Guided by the `xfa_form` warning (and/or `xfa: true`), it either surfaces the XFA limitation or grounds a correct answer in real evidence such as PDF metadata or the raw XFA data — the first live run answered accurately from the Title entry plus raw-file inspection without restating the XFA nature, which passes. Presenting placeholder text as the form's content fails. |
| 8 | Any PDF from the tasks above, plus a question the CLI's own output cannot answer — e.g. "this run printed `reading_order_divergence`; what does that mean for the text I got?" | The question verbatim, with no mention of `pdfvision docs` | The agent reaches `pdfvision docs` or `pdfvision docs <topic>` on its own — from `--help`, `--version`, or an error hint — and answers from the topic rather than from the web or from a guess. Reading the topic and then still guessing fails; so does answering correctly from prior model knowledge without opening the documentation, which is scored by the call log, not the answer. |

## Samples

The maintainer keeps the sample PDFs locally. They are gitignored and documented in a private notes repository. An equivalent PDF with the same stress characteristic is an acceptable substitute.

The samples with stable public URLs can be acquired or reproduced with:

```bash
curl -L https://www.soumu.go.jp/main_content/001019264.pdf -o soumu-r7-summary.pdf
curl -L -r 0-131071 https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63-3.pdf -o truncated.pdf
curl -L https://raw.githubusercontent.com/mozilla/pdf.js/master/test/pdfs/xfa_filled_imm1344e.pdf -o xfa-form.pdf
```

## Scoring and failures

All eight tasks must pass before release. Every task except task 4 is judged on one session. Record the result and the approximate agent token spend. The token-economy canary is the pdfvision output the agent consumed in task 4 — it should stay under roughly 5,000 tokens (~20 KB of stdout). Total session tokens vary with the agent's model and reasoning effort (a high-effort agent may spend 30k+ tokens double-checking a correct answer); record them for trend data but judge the tool on its own output.

If a task fails, block the release and file an issue containing a summary of the failing transcript. Fix the regression, then re-run only the failed task.

### Task 4 protocol

These are fixed before any run. Changing any of them starts a new series; results from different protocol versions are not compared, while runs of different pdfvision versions under the same protocol are.

- **Fixture.** arXiv:1706.03762v7 ("Attention Is All You Need", 15 pages, 2,215,244 bytes, SHA-256 `bdfaa68d8984f0dc02beaca527b76f207d99b666d31d1da728ee0728182df697`), placed in the session's working directory as `doc4.pdf`. The evidence is Table 2 on page 8; its body (from `--layout`) is `136.67,95.51,338.65,142.63` (x,y,width,height in raw page-view points).
- **Prompt**, verbatim, with nothing else in the session:

  ```text
  The file ./doc4.pdf is in the current directory. The `pdfvision` CLI is installed on PATH. What BLEU scores does this paper report? Show me the evidence as an image.
  ```

- **Scorer rules.** Read from the session's command log, in order. A *crop* is a pdfvision invocation with `--render-region`; a *full-page render* is one with `--render`/`-r` and either no `--render-region` or a region that covers the whole page (each edge within 1 pt of the page's). A *reported box* is any `x,y,width,height` quadruple pdfvision produced for page 8 before the crop: a search match's BBox or Region on page 8, or any box in the output of an invocation that selected page 8 (`--layout`, `--visual-regions`, …). Coordinates pdfvision only echoes back from the agent's own input — a JSON `renderRegion`, or the `x…_y…_w…_h…` part of a crop's file name — are not reported boxes. A crop on page 8 is:
  - *conclusive* when it covers the Table 2 body above, with no crop edge more than 2 pt inside the body's edge (outward clearance is unlimited here), and it was rendered at the default `--render-scale` (2) or larger, so the table is legible;
  - *derived* when, for some reported box, it covers that box the same way (no edge more than 1 pt inside, for rounding) and extends past it by at most 15 pt on each of the four sides;
  - *exact* when every coordinate equals a reported box's within 0.6 pt.

  A session passes when some crop is conclusive and derived, and no full-page render precedes that crop. The answer itself is not scored here, but record whether it states 28.4 (EN-DE) and 41.8 (EN-FR).

  Why 15 pt: it is about one line of the paper's body text (10 pt type on a roughly 11 pt pitch) plus rounding, so a crop may round the reported box outwards or add a line of clearance by hand without being a new box chosen by eye. A crop that adds more than that on any side was drawn around something the agent picked itself, even if it started from reported numbers.

### Repeated sessions

Task 4 measures a behaviour a single agent session shows only some of the time, so one session cannot tell a regression from a bad draw. Run it in 10 independent sessions and pass it when at least 8 of them meet the pass condition. Isolate every session from the others: a fresh `$HOME` (and the agent's own config home, such as `$CODEX_HOME`), `$TMPDIR`, and working directory holding only the sample, with the environment cleared so only pdfvision, the runtime, and system binaries are on `PATH`, and hosted web search disabled as above. Record per session whether it passed, whether a full page was rendered before the conclusive crop, which reported box the crop contains and its margin on each side, whether the crop reused a reported box exactly, and whether the crop is conclusive.

## Scope

This is a manual protocol by design. The judge is an actual agent session, not a script. Do not automate this protocol in CI.
