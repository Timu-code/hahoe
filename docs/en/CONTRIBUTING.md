# Contributing

[한국어](../../CONTRIBUTING.md) · English

Bug reports, new rules and code changes are all welcome. Issues and pull requests may be in English or Korean.\
[Development](development.md) says how to run the project, its commands and its folders.

## Before you send it

```
npm run typecheck   # type check
npm test            # unit tests
npm run build && npm run build:extension
npm run e2e -- --project=chrome --project=extension   # browser tests
```

If you changed a rule or the detection model, also run `npm run eval` and see that the numbers did not get worse ([Evaluation](evaluation.md)).

## Commit messages

Write them in English, in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) format.

```
type(scope): summary in the imperative, lowercase (#PR)

Why it changed, wrapped at 72 columns. Refs #12.
```

- Keep the title to 72 characters or fewer, without a period. Start in lowercase unless it is a proper noun.
- The title says what changed and the body says why. An obvious change needs no body.
- One change for each commit, and each commit passes the type check and unit tests.

| type | For |
|---|---|
| `feat` | A feature people can use |
| `fix` | A bug fix |
| `perf` | The same result, faster or lighter |
| `refactor` | Tidier code with the same behavior |
| `test` | Tests only |
| `docs` | Documents, comments and issue forms only |
| `build` | Build settings and the script that fetches the models |
| `ci` | GitHub Actions workflows |
| `chore` | Dependency updates, version bumps and other upkeep |

| scope | Covers |
|---|---|
| `core` | `packages/core`: the engine |
| `ko` | `packages/ko`: the Korean pack and its rules |
| `files` | `packages/files`: document files |
| `web` | `apps/web`: the demo and the installed app |
| `extension` | `apps/extension`: the Chrome extension |
| `desktop` | `apps/desktop`: the Windows program |
| `model` | `train/`: training the detection model |
| `eval` | `eval/`: evaluation |
| `e2e` | `e2e/`: browser tests |
| `github` | `.github/`: issue forms and repository settings |
| `deps` | Dependencies |
| `release` | Version bumps |

If a change touches several places, use the main one. If none stands out, leave the scope out.

```
feat(core): store the mapping as types and numbers
feat(web): lay the installed app out as a phone app (#67)
docs(github): word the issue forms for first-time filers
chore(deps): update svelte, vite and tsx to their latest patches (#80)
chore(release): 0.5.4 (#75)
```

## Pull requests

- Write the title like a commit message. The merge commit is titled with it, followed by `(#number)`.
- In the body, say what changed, which commands you ran and what does not work yet.
- Changes people can see get a line in the [changelog](../../CHANGELOG.md) under "다음 판" (next version), ending with the PR number.\
  Put it under new features (새 기능), fixes (고친 것) or changes (바뀐 것).\
  If you do not write Korean, put the line in the PR body in English.
- Keep each PR to one topic.

## Issues

- Report missed values, text masked by mistake and bugs with the [issue forms](https://github.com/Timu-code/hahoe/issues/new/choose).\
  **Please use made-up values of the same shape, never real personal data.**
- Report security problems, such as original text leaving the browser, in private as the [security policy](SECURITY.md) says.
