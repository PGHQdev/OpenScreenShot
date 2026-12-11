# Security policy

## Reporting a vulnerability

Email [support@openscreenshot.app](mailto:support@openscreenshot.app) with the details. Please
give us a chance to fix the issue before you publish it. We will reply to confirm we
received the report.

Do not open a public GitHub issue for an unpublished vulnerability.

## What the maintainers still have to set outside this repository

These controls cannot be committed as files. They are listed here so a release does not
depend on someone remembering them:

- Branch protection on `main`, and a tag ruleset so only maintainers can create `v*` tags.
- GitHub secret scanning and push protection.
- GitHub Environments named `npm`, `chrome-web-store`, and `amo`, each with required
  reviewers and tag deployments allowed. The release workflows wait on those environments.
  Until the environments exist and require a review, a pushed `v*` tag can still publish.
- npm account: keep trusted publishing, require 2FA, and disallow classic token publishing.
- Chrome Web Store, AMO, and the Google Cloud OAuth client: confirm the privacy-practice
  disclosures match `PRIVACY.md` after this change, and protect those accounts with 2FA.
- Dependabot alerts, in addition to the config in `.github/dependabot.yml`.
