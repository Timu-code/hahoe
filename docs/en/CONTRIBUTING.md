# Contributing

[한국어](../../CONTRIBUTING.md) · English

Bug reports, new rules and code changes are all welcome. Issues and pull requests may be in English or Korean.

## Issues

Report missed values, text masked by mistake and bugs with the [issue forms](https://github.com/Timu-code/hahoe/issues/new/choose).\
**Please use made-up values of the same shape, never real personal data.**\
Report security problems, such as original text leaving the device, in private as the [security policy](SECURITY.md) says.

## Pull requests

[Development](development.md) says how to get the project and run it, and [Adding rules](rules.md) how to add a rule. Run these commands before you send a pull request.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npm run e2e -- --project=chrome --project=extension
```

- If you changed a rule or the detection model, also run `npm run eval` and see that the numbers did not get worse ([Evaluation](evaluation.md)).
- Keep each pull request to one topic.
- Write the title in the format of a commit message. In the body, say what changed, which commands you ran and what does not work yet.
- Changes that people can see get a line each in the "다음 판" (next version) part at the top of the [changelog](../../CHANGELOG.md). If there is no such part, make it.\
  If you do not write Korean, write the line in English in the body of the pull request.

## Commit messages

Write them in English, in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) format.

```
fix(extension): require Chrome 119

PDF.js calls Promise.withResolvers, which Chrome has since 119. In 116
to 118 no PDF could be read, so uploading one always failed.
```

- Write the title as `type(scope): summary`, in the imperative, in 72 characters or fewer and without a period. Start in lowercase unless it is a proper noun.
- The title says what changed. The body says why, with its lines wrapped at 72 columns. An obvious change needs no body.
- One change for each commit, and each commit passes the type check and the unit tests.
- A merge commit is titled with the title of the pull request, followed by `(#number)`.

| type | For |
|---|---|
| `feat` | A feature people can use |
| `fix` | A bug fix |
| `perf` | The same result, faster or lighter |
| `refactor` | Tidier code with the same behavior |
| `test`, `docs` | Tests only, or only documents, comments and issue forms |
| `build`, `ci` | Build settings and the script that fetches the models, GitHub Actions workflows |
| `chore` | Dependency updates, version bumps and other upkeep |

The scope is the folder you changed. If a change touches several, use the main one, and if none stands out, leave the scope out.

- **Named after the folder:** `core`, `ko`, `files`, `web`, `extension`, `desktop`, `eval`, `e2e`
- **Others:** `model` (`train/`), `github` (`.github/`), `deps` (dependencies), `release` (version bumps)
