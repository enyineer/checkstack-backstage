# Changesets

Every change to a published package needs a changeset: run `yarn changeset`,
pick the packages and the bump (patch, minor, major) and describe the change.

Releases only happen in CI. On `main`, the release workflow opens a
"Version Packages" pull request; merging it publishes the new versions to npm
with provenance from the `npm-publish` environment. Never publish from a
local machine.
