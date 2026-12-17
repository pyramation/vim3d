# Vim3D README designs

Three alternatives for organizing the [project README](../../readme.md).
Each takes readers from setup through their first preview and render, but
they prioritize different questions.

| Design | First question it answers | How the page is organized |
| --- | --- | --- |
| [A · Quickstart](README.A-quickstart.md) | How quickly can I see a scene? | A San Francisco–inspired example, a short setup, then links out to the guides |
| [B · Guided tutorial](README.B-guided-tutorial.md) | What can I change in a scene, and what will happen? | A single edit explained in context, with before-and-after renders |
| [C · Toolkit reference](README.C-toolkit-reference.md) | Which package or command do I need? | A working first run, then a CLI reference, architecture, and package map |

The images are Vim3D renders, not illustrations. The Quickstart hero comes
from [`painted-houses.vim3d`](../examples/painted-houses.vim3d), a procedural
row of San Francisco–style houses. The tutorial images
come from [`houses.vim3d`](../../starter/scenes/houses.vim3d), before and after
changing the house count from seven to nine. All three were rendered at
960 × 480 and encoded as WebP.

Relative links are set up for these previews; adjust them when promoting a
design to the repository root.
