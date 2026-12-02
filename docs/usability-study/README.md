# Usability and educational-value study kit

This kit is for evaluating AEROLAB X with students or practitioners. It contains a protocol, the tasks, the questionnaires, a consent template, a data template and a scoring script. **No study has been run yet; no results are claimed anywhere in the project.**

| File | Purpose |
|---|---|
| `README.md` | Protocol (this file) |
| `tasks.md` | Five design tasks with success criteria |
| `sus.md` | System Usability Scale questionnaire |
| `concept-test.md` | Pre/post concept test (10 items) |
| `consent-template.md` | Participant information and consent template |
| `data-template.csv` | One row per participant |
| `../../scripts/sus-score.mjs` | Scores the SUS: `node scripts/sus-score.mjs study.csv` |

## 1. Aim and research questions

- **RQ1 (usability):** Is AEROLAB X usable by its target users? Measured with the System Usability Scale (SUS; Brooke, 1996). A mean above 68 is commonly read as above average (Bangor, Kortum and Miller, 2008).
- **RQ2 (effectiveness):** Can participants complete realistic conceptual-design tasks? Measured as task success and time.
- **RQ3 (learning):** Does a session improve understanding of the trade-offs? Measured as the pre/post concept-test score.

## 2. Ethics

- Obtain approval from your institution's ethics committee before recruiting.
- Use the consent template. Participation is voluntary, anonymous and can be withdrawn.
- Do not collect names in the data file: use participant codes (P01, P02, …).
- The application stores projects only in the participant's browser. Ask participants to use a fresh browser profile, and delete it after the session.

## 3. Participants

- **Target:** 15–30 participants. For example, final-year undergraduate or postgraduate students in aerospace, mechanical, electronics or atmospheric science, plus practitioners if available.
- **Record:** group (student or practitioner), year of study or years of experience, and prior UAV experience (none, hobby, academic, professional).

## 4. Procedure (about 75 minutes)

| Step | Duration | What happens |
|---|---|---|
| 1 | 5 min | Consent and background questions |
| 2 | 10 min | Pre-test (concept test, Form A) |
| 3 | 10 min | Guided tour: Projects, Design Summary, Learning Centre |
| 4 | 35 min | Tasks 1–5 (`tasks.md`), think-aloud optional. The facilitator does not help unless a participant is stuck for more than 3 minutes; record it as an assist. |
| 5 | 10 min | Post-test (concept test, Form B), then the SUS |
| 6 | 5 min | Open questions: what was most and least useful, and what was confusing |

Use the same version of the application for all participants. Record the version shown in the header (for example "Build 15 · v1.0.0").

## 5. Measures and analysis

- **Task success:** 0 (fail), 1 (success with an assist) or 2 (success). Report per task, with time on task.
- **SUS:** report the mean, SD, median and 95 % confidence interval with `scripts/sus-score.mjs`.
- **Learning:** compare pre/post scores with a paired t-test, or with Wilcoxon signed-rank for small or non-normal samples. Report the effect size.
- **Open answers:** thematic coding by two coders; report agreement.
- Report every result, including unfavourable ones.

## 6. References

- J. Brooke, "SUS: A 'quick and dirty' usability scale," in *Usability Evaluation in Industry*, Taylor & Francis, 1996, pp. 189–194.
- A. Bangor, P. T. Kortum, J. T. Miller, "An empirical evaluation of the System Usability Scale," *Int. J. Hum.-Comput. Interact.*, 24(6), 574–594, 2008.
