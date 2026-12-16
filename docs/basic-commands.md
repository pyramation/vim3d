# Interactive controls and commands

Press `:` to enter a command, **Enter** to run it, or **Esc** to close command
mode. **Esc** also leaves select, move and rotate modes. Use **Up** and **Down** in command mode to browse history. Commands
below do not include the `:` key.

## Mouse and keyboard

| Input | Action |
| --- | --- |
| Left / middle / right drag | Orbit / zoom / pan in the model view. |
| `x` / `z` | Toggle zoom / pan on left drag instead of orbit. |
| `i` or `1` | Start a curve. Left-click to place points; press Enter or right-click to finish. |
| `8` / `l` | Toggle orthogonal snapping / cycle the curve preview style. |
| `m` / `r` | Toggle mouse translation / rotation on the selected object. |
| `*` | Toggle mouse selection mode. |
| `j` / `k` | Cycle to the previous / next object for mouse manipulation. Use `select <name>` for command targets. |
| `u` / `v` | Undo / redo. |
| `2` / `h` | Switch to top view / reset the camera. |
| `w` / `s` | Toggle wireframe / smooth shading. |
| Space | Toggle timeline playback. |
| `q` | Quit. |

## Web viewer

`vim3d view` and the `@vim3d/react` viewer use the same keys, from
`@vim3d/threejs`, as a player: editing keys stay off unless the host passes an
`onEdit` handler.

| Input | Action |
| --- | --- |
| Left drag / shift-drag / scroll | Orbit / pan / zoom. |
| Right drag + `W` `A` `S` `D` `Q` `E` | Look and fly; `g` toggles fly mode. |
| Right-click | Object menu (frame, hide, attributes, copy path, look through camera, open graph). |
| `:` | Command palette over the command table; Tab completes, Up / Down recall history. |
| `?` | Key sheet. |
| Esc | Leaves any mode. |
| `j` / `k` / `*` | Previous / next object / pick mode. |
| `f` / `h` / `2` | Frame the selection / reset the camera / top view. |
| `w` / `s` / `p` / `t` / `a` / `n` | Wireframe / smooth / points / textures / lighting / show lights. |
| `7` / `o` / `0` | Axis / grid / default display. |
| Space, Left / Right | Play or pause, step a frame. |

## First modeling exercise

1. Press `i`, left-click to place several curve points, then press Enter.
   You can also load [`scenes/tutorial`](../cpp/scenes/tutorial) to see the exercise
   scripted from start to finish.
2. Enter `bspline 5` to interpolate the curve and `name mycurve` to refer to
   it later. Try `bezier 5` or `bezier2 5` as alternatives.
3. Run the following commands to extrude a grid face and copy the extrusion
   along the curve:

   ```text
   add grid 0 0 1 4
   extrude 0 0 0 10
   name mygrid
   copy mygrid mycurve geo align
   ```

4. Enter `Vexplore`, `add camera`, and `position 100 100 100` to add another
   view.

## Common commands

| Task | Command |
| --- | --- |
| Load or save a scene | `load <sceneFile>`, `save <sceneFile>` |
| Add geometry | `add cube`, `add sphere`, `add grid`, `add circle` |
| Name or select an object | `name <name>`, `select <name>` |
| Move the selected object | `translate <x> <y> <z>` |
| Import OBJ geometry | `file <objFile>` (aliases: `open`, `o`) |
| Export the selected geometry or channel | `write <filename>` |
| Export a selected geometry hierarchy as OBJ | `geo write <filename>` |
| Load an animation channel | `load channel <channelFile>` |
| Generate or scale texture coordinates | `poly texture <s> <t>`, `poly st <s> <t>` |
| Apply a PPM texture | `texture <filename>` |
| Inspect the scene or selection | `list`, `pinfo`, `minfo`, `history` |

See the [cheat sheet](cheet-sheet.md) for more commands,
the [scene guide](scenes.md) for scripting, and the
[recorder guide](recording.md) for image sequences.
