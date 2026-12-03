---
name: vim3d-scenes
description: Author and edit Vim3D scenes and animation channels, run the viewer or unattended recorder, and verify rendered frame sequences.
---

# Use Vim3D

1. Work from the repository root. Follow the [build guide](../../../docs/build.md)
   to build `src/vim3d`; check whether a display is available before launching.
2. Start with a nearby [example](../../../docs/scenes.md#bundled-examples).
   Write plain-text commands in order. Use explicit object names and select
   the intended target before edits. Check that all input paths exist relative
   to the working directory. Keep channel files nonempty and provide numeric
   `x y` rows for animation.
3. For a render, set an explicit camera and light, then add
   `record <dir> <frames> <width> <height>` at the end. Create a fresh writable
   directory first. Start with a small preview. Use Xvfb and a timeout on
   headless Linux; see the [recorder guide](../../../docs/recording.md).
4. Check the exit code and frame count, then confirm that the files have the
   requested dimensions. Inspect a frame for framing and lighting, and inspect
   multiple frames when motion is requested. Report the actual artifact paths
   and any checks you could not perform.

To render a scene somewhere else, end it with `export <file.json> <frames> quit`
in place of `record`; see the [export guide](../../../docs/export.md).

For command spelling and interactive controls, see the
[command cheat sheet](../../../docs/cheet-sheet.md) and
[controls guide](../../../docs/basic-commands.md).
