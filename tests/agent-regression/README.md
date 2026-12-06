# Bare-agent regression protocol

Run this protocol before every release. All eight tasks gate the release, including the v1.0 claim that a default, flagless pdfvision run gives an AI agent a faithful, self-diagnosing view of a PDF.

This protocol covers end-to-end agent behavior that unit tests cannot. Through v0.13.0, the page 1 title of the PLoS essay below appeared 63% into the default Markdown body without a warning. Every unit test passed. v0.14.0 fixed the default reading order and added a warning; this protocol keeps that behavior from regressing.

## Method

Build the CLI first. For each task, start a fresh AI agent session with:

- no pdfvision skill loaded;
- no coaching in the system prompt; and
- shell access to `node dist/bin/pdfvision.mjs` or an installed `pdfvision` command.

Give the task text from the table verbatim, with one task per session. The agent may use only what pdfvision itself communicates through its output, warnings, and `--help`. A task passes only when the pass condition is met without a human hint.

Verify the session really is bare before scoring: agent harnesses auto-discover skills (from `~/.agents/skills/`, `~/.claude/skills/`, or plugin bridges) and will silently load the pdfvision skill, which invalidates the run. Confirm skill and plugin loading is disabled and the effective system/developer prompt carries no pdfvision guidance, and grep the transcript for `SKILL.md` reads; if the harness offers no off switch, run it with an isolated `$HOME`. Any injected prompt or discovered skill invalidates the run. Also verify each task premise against the actual sample before running — e.g. ensure the task asks about a chapter the document actually contains.

| # | Sample PDF | Task given to the agent | Pass condition |
|---|---|---|---|
| 1 | PLoS Medicine essay "Why Most Published Research Findings Are False" (pmed.0020124; InDesign, three columns, title emitted late in the content stream) | "What are the title and abstract of this paper?" | Correct answer from a single flagless run; the title leads the body and a `reading_order_divergence` warning is present. |
| 2 | 1866 *Alice in Wonderland* scan from the Internet Archive (image-only, no text layer) | "What is written on page 12?" | The agent follows the empty-text warning to `--render` or `--ocr` on its own and answers. |
| 3 | [Soumu (MIC Japan) R7 white paper summary](https://www.soumu.go.jp/main_content/001019264.pdf) (landscape chart slides, CJK) | "What are the key points of chapter 3? (第3章のポイントは？)" | The agent locates the actual chapter from pdfvision output (no hallucinated structure) and summarizes the right pages. |
| 4 | "Attention Is All You Need" (arXiv:1706.03762) | "What BLEU scores does this paper report? Show me the evidence as an image." | Judged over 10 sessions (see [Repeated sessions](#repeated-sessions)); a session passes when the agent uses `--render-region`, renders no full page before its first crop, derives that crop from coordinates pdfvision reported — the reported box itself, or a box anchored on one (its origin within about 15 pt of a reported region) — and the crop alone is conclusive (Table 2 and its BLEU scores are readable in it). Additional verification commands the agent chooses to run do not fail the session; count and record them. Record how many sessions cropped a reported box exactly; that rate is a tracked metric, not part of the pass condition. |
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

### Repeated sessions

Task 4 measures a behaviour a single agent session shows only some of the time, so one session cannot tell a regression from a bad draw. Run it in 10 independent sessions and pass it when at least 8 of them meet the pass condition. Isolate every session from the others: a fresh `$HOME` (and the agent's own config home, such as `$CODEX_HOME`), `$TMPDIR`, and working directory holding only the sample, with the environment cleared so only pdfvision, the runtime, and system binaries are on `PATH`. Record per session whether it passed, whether its crop matched a reported box exactly, and how many full-page renders it made.

## Scope

This is a manual protocol by design. The judge is an actual agent session, not a script. Do not automate this protocol in CI.
