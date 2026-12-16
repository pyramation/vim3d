# Commands

Every command a scene can use, made from the table in
[`cpp/src/Commands.cpp`](../cpp/src/Commands.cpp) by `./cpp/src/vim3d --commands`. That one
table also runs each command, checks it (`--check`, `strict`) and answers
`help`, so this page, the checker and Vim3D itself cannot disagree;
`cpp/tests/docs.sh` fails if this page is out of date. [LEGACY-SPEC.md](LEGACY-SPEC.md) says what
the commands mean.

How the arguments are written:

| Written | Means |
| --- | --- |
| `NAME` | the name of an object that exists |
| `CHANNEL`, `CAMERA` | the name of a channel, or a camera, that exists |
| `NEWNAME` | a name nothing else has |
| `PARAM` | a value that can move: `tx ty tz rx ry rz`, `diffr diffg diffb diffa`, `specr` … `speca`, `ambr` … `amba`, `shine` |
| `FLOAT`, `INT` | a number, a whole number |
| `PATH`, `DIR` | a file, a folder, that is there (read from where vim3d started) |
| `OUT` | a file to write |
| `TEXT` | the rest of the line |
| `word` | that word |
| `(a\|b)` | one of those words |
| `[ … ]` | what is inside, or nothing |
| `X*` | any number of X, none included |
| ` \| ` | between whole forms: any one of them |
| `{camera}` | at the start of a form: that form needs a camera current |

## Spec 2 scene imports

`import PATH as NAME` loads a scene as an independent, namespaced instance.
For example, `import buildings/hall.vim3d as east` makes `/obj/east` the
current transform root and mounts imported nodes under `east` in their
respective contexts. Import the same file under another alias to place it
again. Paths are relative to the file containing the import, and imports
cannot run in timed events. See [Scene imports](SPEC.md#scene-imports).

## Generated Spec 1 command table

| Command | Also | Takes | Needs current | What it does |
| --- | --- | --- | --- | --- |
| `quit` | `q` |  |  | closes the window, and vim3d with it |
| `file` | `open`, `o` | `PATH` |  | reads geometry from an OBJ file |
| `znear` | `zNear` | `FLOAT` |  | the nearest the camera sees |
| `zfar` | `zFar` | `FLOAT` |  | the farthest the camera sees |
| `fovy` |  | `FLOAT` |  | how tall the view is, in degrees |
| `texture` |  | `PATH` |  | lays a picture on the current geometry: PNG, JPG, HDR, PSD, ...; WebP, TIFF, HEIC and more by ffmpeg or sips |
| `bezier2` |  | `INT` | geometry | smooths the current curve by halving, N times |
| `bezier` |  | `INT` | geometry | smooths the current curve, N points a span |
| `bspline` |  | `INT` | geometry | smooths the current curve as a B-spline, N points a span |
| `extrude` |  | `FLOAT FLOAT FLOAT \| INT FLOAT FLOAT FLOAT` | geometry | pulls the curve into a surface along (x, y, z), or one face out |
| `revolve` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry | turns the curve into a surface of revolution |
| `compute` |  | `[smooth]` | geometry | works out its normals: one to a face, or blended (smooth) |
| `diffuse` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry or a light | its colour under light (r g b a, 0 to 1) |
| `specular` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry or a light | the colour of its highlight |
| `ambient` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry or a light | its colour in shadow |
| `shininess` |  | `FLOAT` | geometry | how tight the highlight is, 0 to 128 |
| `rotate` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry or a light | turns the current object DEG degrees about the axis (x, y, z) |
| `m` | `translate`, `mv` | `FLOAT FLOAT FLOAT` | an object | moves the current object by (x, y, z); a camera's eye and focus together |
| `scale` |  | `FLOAT FLOAT FLOAT` | geometry | stretches the current object along its own axes |
| `add` |  | `(light\|cam\|camera\|geo\|cube) \| grid [FLOAT [FLOAT [FLOAT [FLOAT [FLOAT]]]]] \| sphere [FLOAT [FLOAT [INT]]] \| (ellipse\|ellipseFace\|circle\|circleFace\|ring\|channel) FLOAT*` |  | makes a new object, which becomes current |
| `load` |  | `PATH \| channel PATH` |  | runs another scene here, or reads a channel |
| `matrix` |  | `FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT` | an object | sets the current object's whole matrix, column by column |
| `position` |  | `FLOAT FLOAT FLOAT` | an object | puts the current object at (x, y, z); a camera's eye |
| `up` |  | `FLOAT FLOAT FLOAT` | a camera (s Cam0) | which way is up for the current camera |
| `lookat` |  | `NAME NAME [INT INT]` |  | the first turns to face the second, every frame |
| `name` |  | `NEWNAME` | anything | names the current object |
| `view` |  | `(model\|channel\|pnormals\|pnums\|fnormals\|normals\|fnums\|nums) \| (cam\|camera) CAMERA \| (bgcolor\|textcolor\|gridcolor) FLOAT FLOAT FLOAT` |  | what the window shows: the background colour, the camera looked through |
| `light` | `l` | `(on\|off\|point\|dir) \| spot [FLOAT FLOAT FLOAT] \| (ltype\|cutoff\|toggle\|constant\|linear\|quadratic) FLOAT \| area FLOAT FLOAT \| atten FLOAT [FLOAT FLOAT]` | a light | sets the current light's kind, cone and fading |
| `copy` | `cp` | `NAME \| NAME NAME (align\|geo\|keep\|points)*` |  | a new object sharing the first's geometry; with a second, a copy at each of its points, as children of a new object |
| `s` | `select` | `NAME` |  | makes the object called NAME current |
| `camera` | `cam` | `{camera} lookat FLOAT FLOAT FLOAT \| (top\|r\|right\|l\|left\|back\|b\|front\|f\|distance) \| FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT` |  | points the current camera (lookat), or sets the view |
| `begin` |  | `[(draw\|bezier\|bspline)]` |  | starts a curve: one point a line until end |
| `end` |  |  |  | ends a curve |
| `register` | `reg` | `NAME PARAM CHANNEL [FLOAT [FLOAT [FLOAT [INT [INT INT]]]]]` |  | drives one of an object's values with a channel, every frame |
| `ref` | `reference` | `NAME PARAM NAME PARAM [FLOAT [FLOAT [FLOAT [INT [INT INT]]]]]` |  | makes one object's value follow another's, every frame |
| `sweep` |  | `NAME [(hallway\|onpath\|onPath) [(hallway\|onpath\|onPath)]]` | geometry | sweeps the curve NAME along the current one |
| `path` |  | `NAME NAME [FLOAT FLOAT FLOAT [INT [INT [INT INT]]]]` |  | moves the first along the points of the second, one a frame |
| `record` |  | `DIR INT [INT INT [png]]` |  | plays from frame 0 and writes each frame to DIR, then quits |
| `strict` |  |  |  | checks every line from here on before it runs |
| `at` |  | `INT TEXT` |  | runs the command when the frame clock reaches the frame |
| `export` |  | `OUT [INT [quit]]` |  | writes the scene as drawn, frame by frame, as JSON |
| `timeline` | `time` | `(play\|stop) \| set INT` |  | plays or stops time, or sets the frame |
| `display` | `disp` | `(none\|default\|wireframe\|axis\|ortho\|texture\|lights\|displaylists\|select) \| (gridsize\|gridstep) INT` |  | what is drawn: none is the scene alone |
| `children` |  | `lookat NAME [INT INT]` | an object | each child of the current object turns to face NAME, every frame |
| `reflection` | `refl` | `FLOAT FLOAT FLOAT` | geometry | how much it reflects (for the ray tracer) |
| `emission` |  | `FLOAT FLOAT FLOAT FLOAT` | geometry or a light | light it gives off itself |
| `refraction` |  | `FLOAT` | geometry | its refractive index (for the ray tracer) |

Known but not part of the format (not checked): `save` `write` `draw` `bounds` `delete` `Vexplore` `Sexplore` `clear` `pinfo` `minfo` `ls` `list` `channel` `chan` `c` `history` `hinfo` `geo` `h` `help` `object` `obj` `poly` `render` `clearall` `tree` `raytrace` `convert` `eval` `testing` `normalmap` `invertNormals` `cloth` `server` `connect` `send`.
