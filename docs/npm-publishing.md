# Publish Vim3D packages to npm

Vim3D publishes through [constructive-io/npm-publish](https://github.com/constructive-io/npm-publish),
not through a workflow in this repository. Version the packages with Lerna in
this repository, then push the release commit and tags to `master`.

In the central [Publish workflow](https://github.com/constructive-io/npm-publish/actions/workflows/publish.yml),
select **vim3d**, set **mode** to **publish-only**, and run it on `main`.
Select **dry-run** to preview without publishing. Approve the `npm-publish`
environment when prompted. The workflow builds the committed versions from
`master` and skips versions already on npm.

Each package's **Settings → Trusted publishing** uses this GitHub Actions entry:

| Setting | Value |
| --- | --- |
| Organization or user | `constructive-io` |
| Repository | `npm-publish` |
| Workflow filename | `publish.yml` |
| Environment name | `npm-publish` |
| Allowed actions | Allow `npm publish` |

See the central [Vim3D package list](https://github.com/constructive-io/npm-publish/blob/main/vim3d.txt)
and [npm admin guide](https://github.com/constructive-io/npm-publish/blob/main/docs/npm-admin-guide.md#3-npm-trust-the-workflow-on-every-package).
