# Publication and archiving (Build 15)

This guide covers reproducing the paper's results, archiving a release with a DOI, and submitting the manuscript. Steps marked **(owner)** need the author's own accounts and cannot be done from the repository.

## 1. Reproduce every number and figure

```bash
git clone https://github.com/batraamul/Drone_Design.git && cd Drone_Design
npm ci
npm run benchmarks     # 48 validation cases → benchmarks/RESULTS.md, results.json, paper/generated/*.tex
npm run figures        # paper/figures/*.svg and *.png (PNG needs: npx playwright install chromium)
npm run paper          # paper/main.pdf (needs pdflatex; uses IEEEtran.cls if installed)
```

`npm run benchmarks` exits with an error if any case leaves its tolerance, and it also runs in CI. The manuscript takes every number from `paper/generated/`, so the text cannot drift from the code.

## 2. Archive the release on Zenodo and get a DOI (owner)

1. Sign in at <https://zenodo.org> with the GitHub account that owns `batraamul/Drone_Design`.
2. Open **Account → GitHub** and switch the repository **on**. Zenodo then archives every new GitHub release.
3. Publish (or re-publish) the GitHub release `v1.0.0`. If the release was created before step 2, create a new patch release (for example `v1.0.1`): Zenodo only archives releases made after the switch is on.
4. Zenodo reads `.zenodo.json` (title, creator, licence, keywords) and mints two DOIs: a *version* DOI and a *concept* DOI covering all versions. Cite the concept DOI in general and the version DOI for exact reproducibility.
5. Add the DOI to:
   - `CITATION.cff` (`doi:`);
   - the README badge;
   - the footnote in `paper/main.tex` ("Archived release: …").

   Then commit.

## 3. Submit the manuscript (owner)

- **Draft:** `paper/main.tex`, with figures and tables generated from the code.
- **Suggested venues** (in `docs/roadmap.md`):
  - IEEE Access (open access);
  - IEEE Transactions on Education (teaching focus);
  - SoftwareX or JOSS (software papers).
- **Before submitting:**
  1. Compile with the journal's own class (IEEEtran on Overleaf).
  2. Check the page limit and reference style.
  3. Complete the author block.
  4. Review the AI-assistance disclosure in the Acknowledgment against the journal's policy.
  5. Add the Zenodo DOI.
  6. Decide whether to include the usability study after running it. The kit is in `docs/usability-study/`; the draft makes no usability claims.
- **Cover letter points:**
  - open source (Apache-2.0);
  - reproducible benchmarks (`npm run benchmarks`);
  - explicit provenance;
  - civilian and non-weapon scope.

## 4. What the release does not claim

- No usability results: the study kit is provided, but no study has been run.
- No certification or qualification: the assurance tools are planning aids.
- No flight readiness for any design.
