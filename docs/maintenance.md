# Website maintenance

## Data sources

The [Peppi importer](../src/lib/peppi/catalogue.ts) selects the curriculum year that starts on 1 August in Helsinki. The course directory, pathway map and homepage figures all use `courses.json`. The importer matches prerequisites by course code, title or configured alias and records the original Peppi wording in `evidence`. Courses with no published seat limit do not contribute to the capacity estimate.

The [listings configuration](../src/lib/listings/config.ts) covers thesis supervisors, reviewers, GitHub repositories and topics. The [importer](../src/lib/listings/model.ts) identifies duplicate theses by handle or normalized DOI. It sorts by issue date, newest first, with undated works last and IDs breaking ties. If repository metadata is unavailable, tool cards use saved descriptions or, failing that, the editorial text.

Thesis additions do not need a baseline edit. Use `vp run listings:update` to incorporate additions into the baseline and `vp run listings:update --review` for order-only changes. For an intentional removal, remove the ID from the affected baseline list and add it to `reviewedThesisRemovals` in the listings configuration until the corrected snapshot is saved. The same check protects against losing supervision on a retained thesis.

The publications archive uses OuluCRIS unit records from the current and preceding nine calendar years: [verified first authors](../src/data/author.config.ts) and individually approved collaborations. The archive lists the publication types present in OuluCRIS records. The Research page shows the five latest first-author publications explicitly marked as peer-reviewed by OuluCRIS. If an in-window record disappears or changes first author, the publication update stops: inspect the record before adding its URL and previous first author to `reviewedChanges`.

### Reviewing collaborations

A configured `watchCollaborations: true` author must match both the published byline and linked OuluCRIS ID within their membership years. Trusted first authors still qualify automatically. Other matches block publication updates until reviewed, not other sources or offline builds. A single paper approval never grants author membership; promoted authors do not become watchers.

Run `vp run publications:review` to list pending papers from OuluCRIS. Add `--check` to fail on pending papers or `--watch PERSON_ID` to preview discovery through a configured author without saving changes.

Use the publication ID from its URL with `--include ID` or `--exclude ID`. Add `--save` to record the decision and commit the [review ledger](../src/data/publication-review.json). To preview an author, verify the suggested identity and use `--promote ID`, optionally with `--from YEAR` or `--through YEAR`. Add verified authors directly to the [author configuration](../src/data/author.config.ts).

## Content validation

TypeScript 7.0 checks TypeScript files. Vite+’s `tsrs` checks Astro templates using `tsconfig.astro.json`. MDX frontmatter fields must be nonempty strings; pages may also set `headingSuffix`. Unknown fields fail validation. For a new page type, extend `pageFrontmatter` and give the type its own collection, excluding those pages from the general collection.

## GitHub Pages setup

1. Select **GitHub Actions** in Settings → Pages, keep `ouspg.org` as the custom domain and allow deployments from `main` to the `github-pages` environment without manual approval.
2. Allow Actions to create and update `site-data`. This branch holds the validated JSON files under `public/data/`; it is not the Pages source. Code releases use the committed snapshots only until `site-data` exists.
3. In Settings → Actions → General, enable “Allow GitHub Actions to create and approve pull requests.” The snapshot workflow opens PRs but does not approve or merge them. Require human review and the `checks` status check on `main`. If GitHub prompts you to approve a bot PR’s workflow run, select “Approve workflows to run.” No personal access token is required.

Pushes to `main` deploy after checks and a production build. From the Actions tab, run **Refresh snapshots** on `main` to fetch fresh data or **CI** to use saved data. Both deploy on success. A refresh deploys before opening the backport PR. Backport PRs omit timestamp-only differences; the built JSON retains its actual retrieval times. Dependabot groups minor and patch updates by ecosystem and proposes major updates separately. No updates are auto-merged.

## Partial refreshes

`vp run data:refresh` is strict: a failed source leaves the whole snapshot directory unchanged. The daily workflow uses `--allow-stale` to reuse the previous file for a failed source, including pending reviews. Missing or invalid fallbacks block deployment. The combined data must pass checks and the production build. After deployment and the backport step, `report-stale-sources` fails the run if it reused a file. Check the `Refresh sources independently` log for the reason.

## Recovering an interrupted run

A successful build copies `public/data/` unchanged to `dist/data/`. Both refresh and build stage their output under `.site-work/`. Before removing a leftover staging directory, confirm neither command is running. If the target directory is missing, move `.site-work/previous/` back to `public/data/` for an interrupted refresh or `dist/` for an interrupted build. Only then remove the staging directory and retry.
