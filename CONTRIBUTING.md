# Contributing

Bug reports and small fixes are welcome.

## Before you start

- [Open an issue](https://github.com/aravhawk/stolen-arc/issues) for bugs and ideas. Include your browser, device, input method and the steps to reproduce the problem.
- For larger changes, open an issue first so we can agree on the direction.
- Report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Make a change

Use Node.js 24 or later and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

- Open a pull request against `main`. Changes reach `main` only through pull requests.
- Add or update a test when you change behavior. Do not skip or loosen existing tests.
- Keep the saved data keys and ghost link format working. Several still use the old `hard-deck` name so older saves and links open.
- Do not edit the prompts or transcripts under `submission/`. They are a historical record.
- Credit any third-party material in [third-party-notices.txt](public/third-party-notices.txt), with its exact license notice.

## Rights

This project has no license. Being able to read the source or send a contribution does not give permission to reuse the code, art, audio or other material. Third-party material keeps its own terms.
