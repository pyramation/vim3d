# Publish Vim3D packages to npm

In each npm package's **Settings → Trusted publishing**, add a **GitHub Actions**
trusted publisher with these values:

| Setting | Value |
| --- | --- |
| Organization or user | `pyramation` |
| Repository | `vim3d` |
| Workflow filename | `publish.yml` |
| Environment name | Leave blank |
| Allowed actions | Allow `npm publish` |

Configure this on `vim3d`, `vim3d.js`, and each of these scoped packages:
`@vim3d/assets`, `@vim3d/blender`, `@vim3d/buildings`, `@vim3d/cli`,
`@vim3d/core`, `@vim3d/geojson`, `@vim3d/kit`, `@vim3d/parser`,
`@vim3d/patterns`, `@vim3d/people`, `@vim3d/plants`, `@vim3d/react`,
`@vim3d/streets`, `@vim3d/threejs`, `@vim3d/tiles`, and `@vim3d/vehicles`.
A new package name must first be published to npm before you can configure its
trusted publisher. No npm token is needed in GitHub Actions.

Use Lerna to version the packages. After pushing the versioned commit to
`master`, run **Publish npm packages** from the Actions tab on `master`. Leave
the package input empty to publish all missing versions in dependency order,
or supply one package name to publish it after its dependencies are available.
Select **dry_run** to build and preview the tarballs without publishing,
including versions that already exist.

For a single-package release, pushing its Lerna tag (e.g.
`@vim3d/core@0.23.1` or `vim3d.js@0.4.4`) also runs the workflow, provided
the tagged commit is on `master` and its manifest matches the tag. Use the
manual workflow for multi-package releases: GitHub does not emit tag push
events when more than three tags are pushed together. Existing npm versions
are skipped on subsequent runs.
