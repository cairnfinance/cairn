# First visit | Facilitator only

Keep this key off the participant's screen. Use the [read-aloud script](first-visit.md)
unchanged, including on retests. This is a study plan, not a report of findings.

## Frozen baseline

- Page: https://cairnfinance.xyz/ (start at the top, no fragment).
- Website revision: [3723bd1478f856319ecc40a9344386f7b6b148df](https://github.com/cairnfinance/cairn/commit/3723bd1478f856319ecc40a9344386f7b6b148df).

The live URL can change. Before a baseline session, verify the deployed revision
or use `npm start` in a clean checkout of that revision at http://127.0.0.1:3193/.
Record the actual URL and SHA. Keep later revisions in separate rounds.

## Run a session

With permission, aim for five first-time adult readers across payout leads and
contributors. Do not recruit from waitlist records or submit the form. Use a
fresh anonymous code for each session. Record role, prior exposure, seconds on
the page, each first answer in brief, any hints, form discovery and confusion.
Keep notes private, outside Git. Don't collect contacts or wallet details.

Open [scorecard.html](scorecard.html) directly from the checkout in a private
browser window, not from the website or GitHub. It works offline. Use one sheet
per visit to the frozen revision; choose the URL actually shown. Enter only
anonymous paraphrases. Nothing is submitted or saved automatically. To retain
a sheet with consent, print to a private location outside the repository with
browser headers and footers disabled. Close the window between sessions.

## Answer key

| Prompt | Count as correct |
| --- | --- |
| One share | A proportional claim on each asset in the basket. An equivalent explanation in the reader's own words is enough. |
| Three Everyday shares | 3 XLM and 1.5 USDC. |
| Joining | Points to a "Join the waitlist" link or the pilot form at `#waitlist`. No signup needed. |
| Five Everyday shares | 5 XLM and 2.5 USDC. Score independently of the three-share answer. |

Everyday illustrates 124 XLM and 62 USDC backing 124 shares. Divide each
reserve by 124, then multiply by the requested count. Accept either asset
order and equivalent decimals. Percentages alone aren't quantities.

## Score before explaining

- Mark the first response correct, incorrect/unsure, skipped (asked but
  declined) or not asked. Never replace it with a later correction.
- Flag any hint before the answer, including help on an earlier prompt that
  gave away this one. A correct answer after a hint is assisted.
- For each quantity question, note whether the exact answer was on screen.
  The three-share example may already be visible. A displayed answer is not
  independent calculation. If exposure is uncertain, don't assume it was hidden.
- Keep skipped and unasked prompts distinct from incorrect answers. Report
  counts for each, including incomplete visits. No-shows are not attempts.
  Track repeat or uncertain visits separately from first visits.
- The learning target is four unaided, correct five-share answers among five
  first-time readers. Use the first five eligible visits, not just successes.
  Show missing responses and report insufficient evidence if the round is
  incomplete. With no sessions, report **pending**, not a percentage.
