# Interactive controls

## Web viewer

`vim3d-cli view` and the `@vim3d/react` viewer use the same keys, from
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

See the [CLI guide](../packages/cli/README.md#view) for help opening a scene.
