# OUSPG website

## Updating the People page

Edit the [people directory](src/data/people.ts) and open a pull request against `main`. For a new member, set `status` to `current` and provide a `name` and `title`.

The optional `url` field accepts a single profile URL or an array of one or more URLs. Use `url` only once per person and put each URL in the array on its own line.

To move someone to `alumni` or `affiliated`, change their status and remove their title. Publish their name with consent, or omit it for an anonymous entry if they wanted to be included in that way. Only anonymous entries can include a `statement` about their current job.

Use one field per line. Run `vp install`, then `vp run check` before submitting. To fix the layout, run `vp run lint:people --fix` or use Oxc in [Zed](https://zed.dev/extensions/oxc) or [VS Code](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode).

## Adding a course

Add the exact Peppi course code to [`courseCodes`](src/lib/peppi/config.ts). After the change is merged, the daily refresh lists the course once Peppi provides an English title, credits and enough information to identify the degree. A semester assignment is not required.

## Listing supervised theses

Add the supervisor, not the student, to the [listings configuration](src/lib/listings/config.ts). Use one entry per person and copy the name as OuluREPO records it, including accents and surname order. For example, `{ name: 'Wieser, Christian', roles: ['instructor'] }` finds theses he supervised. Use `firstReviewer` or `secondReviewer` for review work. A reviewer match alone does not put a thesis on the supervised list. Set `thesisSince` to an inclusive start date (`YYYY-MM-DD`) if needed.

By default, matches are included unless their handles appear in [`thesisHandles`](src/data/thesis-review.json). For an `allowlist` contributor, `thesisHandles` lists approvals and `reviewedHandles` lists exclusions. Run `vp run theses:review` to decide each new allowlist match, including co-supervised theses. Add `--check` to report pending decisions without saving.

New eligible theses publish automatically. The importer checks for duplicates, missing IDs and order changes against the [baseline](src/data/listings-baseline.json) and the last saved snapshot. See [maintenance](docs/maintenance.md#data-sources) for reviewing corrections.

## Listing research publications

Add the first author’s name and OuluCRIS person ID to the [author configuration](src/data/author.config.ts). The daily search checks both the byline and linked identity in records from the Biomimetics and Intelligent Systems unit. Use `ouspgYears` to limit inclusion by publication year. Both `from` and `through` are optional and inclusive. Run `vp run lint:authors --fix` to put each field and alias on its own line.

Enable `watchCollaborations: true` to send coauthored papers to [publication review](docs/maintenance.md#reviewing-collaborations).

## Local development

`vp run check` verifies the roster layout, validates types and MDX frontmatter, and runs the tests offline. Use `vp run typecheck` for types and frontmatter alone. MDX sections require `title`; pages also require `layout` and `description`. See the [frontmatter schemas](src/lib/frontmatter.ts) and [content collections](src/content.config.ts) when adding a page type.

`vp run dev` and `vp run build` use snapshots from `public/data/`. Without `listings.json`, local development shows a notice and production builds fail. Run `vp run data:refresh` or restore the file from a trusted build. The ID baseline contains no thesis records.

## Publishing

[CI](.github/workflows/ci.yml) deploys successful builds of `main` to GitHub Pages using `site-data` when available. Pull requests build with committed snapshots and never deploy. The [daily refresh](.github/workflows/snapshots.yml) runs at 03:17 UTC, saves validated snapshots to `site-data` and deploys before opening a PR to sync `main`. If a source fails or needs review, the workflow reports it and reuses that source’s last valid snapshot so other updates can ship.

[Dependabot](.github/dependabot.yml) proposes weekly npm and GitHub Actions updates for review. The [maintenance guide](docs/maintenance.md) covers data sources, Pages setup and recovery after an interrupted build.

## License

The [MIT license](LICENSE) covers code and developer documentation. Original prose uses [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Archive quotations on the [About page](src/pages/about.mdx) use [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
