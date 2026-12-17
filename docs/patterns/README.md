# Patterns: the catalogue

Every texture `@vim3d/patterns` knows by name: 14 kinds. Each is a few expressions over a place on a
surface, baked to images, and `geo:pattern` puts one on a mesh. A scene can change a kind's numbers and colours,
or write a pattern of its own in the same words.

This page is written by the package from its own data (`patternsCatalog()`), so it lists what the code holds:
`node packages/patterns/scripts/catalog.mjs` writes it again, and `--render` makes the pictures. What a
definition can hold is in the specification under [Patterns](../SPEC.md#patterns).

- [Kinds](#kinds): [`brick`](#brick), [`stone`](#stone), [`concrete`](#concrete), [`plaster`](#plaster), [`wood`](#wood), [`marble`](#marble), [`tiles`](#tiles), [`shingles`](#shingles), [`asphalt`](#asphalt), [`sand`](#sand), [`grass`](#grass), [`rust`](#rust), [`fabric`](#fabric), [`checker`](#checker)
- [Changing a kind](#changing-a-kind)
- [Writing your own](#writing-your-own)
- [Clouds](#clouds): [`cumulus`](#cumulus), [`stratocumulus`](#stratocumulus), [`altocumulus`](#altocumulus), [`cirrus`](#cirrus), [`stratus`](#stratus), [`overcast`](#overcast)
- [Water](#water): [`pond`](#pond), [`pool`](#pool), [`lake`](#lake), [`river`](#river), [`harbour`](#harbour), [`sea`](#sea)
- [Skies](#skies): [`clear`](#sky-clear), [`fair`](#sky-fair), [`hazy`](#sky-hazy), [`mackerel`](#sky-mackerel), [`broken`](#sky-broken), [`overcast`](#sky-overcast), [`mist`](#sky-mist), [`storm`](#sky-storm)

## Using one

A mesh or a box connected to the node comes out wearing the pattern, at its true size on every face: a brick is as
long on a short wall as on a long one.

    node /geo/wall geo:box
    set width 6
    set height 3
    set depth 0.3
    node /geo/brick geo:pattern
    set kind brick
    connect /geo/wall/geometry /geo/brick/geometry
    add geo
    name wall
    connect /geo/brick/geometry /obj/wall/geometry

With nothing connected, the node gives a piece of surface `width` by `depth`, lying `flat` or standing
`upright` (`lie`): a floor, a path, a panel. `resolution` is the size of the image (128; up to 1024), and
`size` how far one tile of it reaches.

## Kinds

![brick, stone, concrete, plaster, wood](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/patterns-1.jpg)

Left to right:

1. `brick`
2. `stone`
3. `concrete`
4. `plaster`
5. `wood`

![marble, tiles, shingles, asphalt, sand](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/patterns-2.jpg)

Left to right:

1. `marble`
2. `tiles`
3. `shingles`
4. `asphalt`
5. `sand`

![grass, rust, fabric, checker](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/patterns-3.jpg)

Left to right:

1. `grass`
2. `rust`
3. `fabric`
4. `checker`

### `brick`

A brick wall in running bond: courses of bricks, each half a brick along from the one below, no two bricks quite the same shade, with joints set back.

A tile is 1.2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `across` | 5 | 1 | 40 | How many bricks a tile holds along a course. |
| `courses` | 16 | 2 | 80 | How many courses a tile holds (an even number). |
| `mortar` | 0.012 | 0 | 0.05 | The width of a joint. |
| `vary` | 0.6 | 0 | 1 | How much one brick differs from the next. |

Colours: `dark` #6e3324, `brick` #99472f, `light` #b8674a, `mortar` #b9b2a4.

<details><summary>Its definition</summary>

```json
{
  "size": 1.2,
  "params": {
    "across": {
      "default": 5,
      "min": 1,
      "max": 40
    },
    "courses": {
      "default": 16,
      "min": 2,
      "max": 80
    },
    "mortar": {
      "default": 0.012,
      "min": 0,
      "max": 0.05
    },
    "vary": {
      "default": 0.6,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "dark": "#6e3324",
    "brick": "#99472f",
    "light": "#b8674a",
    "mortar": "#b9b2a4"
  },
  "let": {
    "n": "max(1, round(@across))",
    "m": "2 * max(1, round(@courses / 2))",
    "l": "@size / @n",
    "h": "@size / @m",
    "d": "brick(@x, @y, @l, @h, @mortar)",
    "face": "smoothstep(0, 0.004, @d)",
    "id": "brickid(@x, @y, @l, @h, 0, @n, @m)",
    "grain": "fbm(@u * 40, @v * 40, 3, 0.5, 0, 40)"
  },
  "color": {
    "mix": [
      "@mortar",
      {
        "ramp": "0.5 + (@id - 0.5) * @vary + @grain * 0.12",
        "stops": [
          [
            0,
            "@dark"
          ],
          [
            0.5,
            "@brick"
          ],
          [
            1,
            "@light"
          ]
        ]
      }
    ],
    "by": "@face"
  },
  "height": "@face * 0.006 + @grain * 0.0008",
  "roughness": "0.92 - 0.08 * @face"
}
```

</details>

### `stone`

Flagstones: irregular stones of several greys fitted together, with a dark joint between them.

A tile is 2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `stones` | 5 | 1 | 30 | How many stones a tile holds each way. |
| `joint` | 0.06 | 0 | 0.3 | The width of a joint, as a share of a stone. |

Colours: `dark` #6b665e, `stone` #8f8a80, `light` #aaa598, `joint` #4a463f.

<details><summary>Its definition</summary>

```json
{
  "size": 2,
  "params": {
    "stones": {
      "default": 5,
      "min": 1,
      "max": 30
    },
    "joint": {
      "default": 0.06,
      "min": 0,
      "max": 0.3
    }
  },
  "colors": {
    "dark": "#6b665e",
    "stone": "#8f8a80",
    "light": "#aaa598",
    "joint": "#4a463f"
  },
  "let": {
    "n": "max(1, round(@stones))",
    "edge": "worley2(@u * @n, @v * @n, 0, @n)",
    "face": "smoothstep(@joint * 0.5, @joint, @edge)",
    "id": "cell(@u * @n, @v * @n, 0, @n)",
    "grain": "fbm(@u * 24, @v * 24, 4, 0.55, 5, 24)"
  },
  "color": {
    "mix": [
      "@joint",
      {
        "ramp": "@id + @grain * 0.25",
        "stops": [
          [
            0,
            "@dark"
          ],
          [
            0.5,
            "@stone"
          ],
          [
            1,
            "@light"
          ]
        ]
      }
    ],
    "by": "@face"
  },
  "height": "@face * 0.012 + @grain * 0.002",
  "roughness": "0.9 - 0.15 * @face"
}
```

</details>

### `concrete`

Poured concrete: pale grey in soft blotches, with fine speckle and a few pinholes.

A tile is 2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `blotch` | 0.5 | 0 | 1 | How strong the blotches are. |

Colours: `dark` #8a8882, `light` #bcb9b0.

<details><summary>Its definition</summary>

```json
{
  "size": 2,
  "params": {
    "blotch": {
      "default": 0.5,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "dark": "#8a8882",
    "light": "#bcb9b0"
  },
  "let": {
    "a": "fbm(@u * 3, @v * 3, 5, 0.5, 0, 3)",
    "s": "noise2(@u * 96, @v * 96, 1, 96)",
    "pit": "(1 - smoothstep(0.02, 0.12, worley(@u * 30, @v * 30, 2, 30))) * step(0.9, cell(@u * 30, @v * 30, 2, 30))"
  },
  "color": {
    "ramp": "0.5 + @a * @blotch + @s * 0.08 - @pit * 0.4",
    "stops": [
      [
        0,
        "@dark"
      ],
      [
        1,
        "@light"
      ]
    ]
  },
  "height": "@s * 0.0005 - @pit * 0.002",
  "roughness": "0.88"
}
```

</details>

### `plaster`

Rendered wall: one colour, thrown on rough, with soft swells of light and shade.

A tile is 1.5 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `rough` | 0.6 | 0 | 1 | How rough the surface is thrown. |

Colours: `shade` #c9bfa8, `wall` #ded5bf.

<details><summary>Its definition</summary>

```json
{
  "size": 1.5,
  "params": {
    "rough": {
      "default": 0.6,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "shade": "#c9bfa8",
    "wall": "#ded5bf"
  },
  "let": {
    "a": "billow(@u * 12, @v * 12, 4, 0.6, 0, 12)",
    "b": "fbm(@u * 2, @v * 2, 3, 0.5, 4, 2)"
  },
  "color": {
    "ramp": "0.55 + @b * 0.35 - @a * 0.25 * @rough",
    "stops": [
      [
        0,
        "@shade"
      ],
      [
        1,
        "@wall"
      ]
    ]
  },
  "height": "@a * 0.004 * @rough",
  "roughness": "0.95"
}
```

</details>

### `wood`

Boards laid side by side: each its own tone, with the grain running along it and a dark line between boards.

A tile is 1.2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `boards` | 6 | 1 | 40 | How many boards a tile holds. |
| `grain` | 0.6 | 0 | 1 | How strong the grain is. |

Colours: `dark` #5c4129, `wood` #8a6540, `light` #a98253, `gap` #2e2117.

<details><summary>Its definition</summary>

```json
{
  "size": 1.2,
  "params": {
    "boards": {
      "default": 6,
      "min": 1,
      "max": 40
    },
    "grain": {
      "default": 0.6,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "dark": "#5c4129",
    "wood": "#8a6540",
    "light": "#a98253",
    "gap": "#2e2117"
  },
  "let": {
    "n": "max(1, round(@boards))",
    "row": "floor(@v * @n)",
    "f": "fract(@v * @n)",
    "gap": "smoothstep(0, 0.035, min(@f, 1 - @f))",
    "wave": "fbm(@u * 2, @v * @n * 3, 4, 0.55, @row * 13, 2, @n * 3)",
    "ring": "abs(fract(@f * 5 + @wave * 1.6 + rand(@row + 7)) - 0.5) * 2",
    "tone": "rand(@row * 3 + 1 + @seed)"
  },
  "color": {
    "mix": [
      "@gap",
      {
        "ramp": "0.2 + @tone * 0.6 + (@ring - 0.5) * 0.5 * @grain",
        "stops": [
          [
            0,
            "@dark"
          ],
          [
            0.5,
            "@wood"
          ],
          [
            1,
            "@light"
          ]
        ]
      }
    ],
    "by": "@gap"
  },
  "height": "@gap * 0.003 + @ring * 0.0004 * @grain",
  "roughness": "0.6 + 0.15 * @ring"
}
```

</details>

### `marble`

Polished marble: pale, with dark veins that wander and fork, and a faint cloud between them.

A tile is 2 across. It gives its colours and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `veins` | 2 | 1 | 12 | How many veins cross a tile. |
| `wander` | 1.1 | 0 | 4 | How far the veins wander from straight. |

Colours: `vein` #4c4b55, `cloud` #cdc8c0, `marble` #f1eee7.

<details><summary>Its definition</summary>

```json
{
  "size": 2,
  "params": {
    "veins": {
      "default": 2,
      "min": 1,
      "max": 12
    },
    "wander": {
      "default": 1.1,
      "min": 0,
      "max": 4
    }
  },
  "colors": {
    "vein": "#4c4b55",
    "cloud": "#cdc8c0",
    "marble": "#f1eee7"
  },
  "let": {
    "w": "fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)",
    "fine": "fbm(@u * 9, @v * 9, 4, 0.5, 2, 9)",
    "line": "abs(sin((@u * max(1, round(@veins)) + @v + @w * @wander) * $PI))",
    "vein": "pow(@line, 0.35) * (0.85 + 0.15 * @fine)"
  },
  "color": {
    "ramp": "@vein",
    "stops": [
      [
        0,
        "@vein"
      ],
      [
        0.55,
        "@cloud"
      ],
      [
        1,
        "@marble"
      ]
    ]
  },
  "roughness": "0.12 + 0.25 * (1 - @vein)"
}
```

</details>

### `tiles`

Square tiles in two colours laid as a board, with grout between and a slight shine.

A tile is 1.2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `count` | 4 | 2 | 40 | How many tiles a tile of the pattern holds each way (an even number). |
| `grout` | 0.03 | 0 | 0.2 | The width of the grout, as a share of a tile. |

Colours: `one` #e9e4d8, `two` #3e5a66, `grout` #8f8b82.

<details><summary>Its definition</summary>

```json
{
  "size": 1.2,
  "params": {
    "count": {
      "default": 4,
      "min": 2,
      "max": 40
    },
    "grout": {
      "default": 0.03,
      "min": 0,
      "max": 0.2
    }
  },
  "colors": {
    "one": "#e9e4d8",
    "two": "#3e5a66",
    "grout": "#8f8b82"
  },
  "let": {
    "n": "2 * max(1, round(@count / 2))",
    "fx": "fract(@u * @n)",
    "fy": "fract(@v * @n)",
    "face": "smoothstep(@grout * 0.5, @grout, min(min(@fx, 1 - @fx), min(@fy, 1 - @fy)))",
    "which": "checker(@u * @n, @v * @n)",
    "shade": "rand(floor(@u * @n) * 31 + floor(@v * @n) * 17 + @seed) * 0.08"
  },
  "color": {
    "mix": [
      "@grout",
      {
        "mix": [
          "@one",
          "@two"
        ],
        "by": "@which"
      }
    ],
    "by": "@face * (1 - @shade)"
  },
  "height": "@face * 0.003",
  "roughness": "0.75 - 0.5 * @face"
}
```

</details>

### `shingles`

Roof shingles: rows of tabs that overlap the row below, each darker under the row above and a little different from its neighbour.

A tile is 1.2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `across` | 6 | 1 | 40 | How many tabs a tile holds along a row. |
| `rows` | 8 | 2 | 60 | How many rows a tile holds (an even number). |
| `vary` | 0.5 | 0 | 1 | How much one tab differs from the next. |

Colours: `dark` #3c3f45, `shingle` #5a5e66, `light` #787c84, `gap` #1f2023.

<details><summary>Its definition</summary>

```json
{
  "size": 1.2,
  "params": {
    "across": {
      "default": 6,
      "min": 1,
      "max": 40
    },
    "rows": {
      "default": 8,
      "min": 2,
      "max": 60
    },
    "vary": {
      "default": 0.5,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "dark": "#3c3f45",
    "shingle": "#5a5e66",
    "light": "#787c84",
    "gap": "#1f2023"
  },
  "let": {
    "n": "max(1, round(@across))",
    "m": "2 * max(1, round(@rows / 2))",
    "l": "@size / @n",
    "h": "@size / @m",
    "slot": "smoothstep(0, 0.006, brick(@x, @y, @l, @h, 0.012))",
    "lap": "fract(@y / @h)",
    "id": "brickid(@x, @y, @l, @h, 0, @n, @m)",
    "grit": "noise2(@u * 80, @v * 80, 3, 80)"
  },
  "color": {
    "mix": [
      "@gap",
      {
        "ramp": "0.5 + (@id - 0.5) * @vary + @grit * 0.15 - smoothstep(0.75, 1, @lap) * 0.5",
        "stops": [
          [
            0,
            "@dark"
          ],
          [
            0.5,
            "@shingle"
          ],
          [
            1,
            "@light"
          ]
        ]
      }
    ],
    "by": "@slot"
  },
  "height": "(1 - @lap) * 0.008 * @slot",
  "roughness": "0.9"
}
```

</details>

### `asphalt`

Road surface: near black, made of small stones of slightly different greys, worn paler in patches.

A tile is 2 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `wear` | 0.4 | 0 | 1 | How much of it is worn paler. |

Colours: `tar` #2b2b2d, `stone` #4a4a4c, `worn` #6a6965.

<details><summary>Its definition</summary>

```json
{
  "size": 2,
  "params": {
    "wear": {
      "default": 0.4,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "tar": "#2b2b2d",
    "stone": "#4a4a4c",
    "worn": "#6a6965"
  },
  "let": {
    "id": "cell(@u * 70, @v * 70, 0, 70)",
    "d": "worley(@u * 70, @v * 70, 0, 70)",
    "patch": "smoothstep(0.1, 0.5, 0.5 + fbm(@u * 3, @v * 3, 4, 0.5, 6, 3)) * @wear"
  },
  "color": {
    "ramp": "@id * 0.6 + @patch * 0.5 + (0.5 - @d) * 0.2",
    "stops": [
      [
        0,
        "@tar"
      ],
      [
        0.5,
        "@stone"
      ],
      [
        1,
        "@worn"
      ]
    ]
  },
  "height": "(0.5 - @d) * 0.0015",
  "roughness": "0.95"
}
```

</details>

### `sand`

Sand blown into ripples: pale, with long low ridges that wander, and darker in the hollows.

A tile is 3 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `ripples` | 9 | 1 | 40 | How many ripples cross a tile. |

Colours: `hollow` #b79a6c, `sand` #d6bd8c, `crest` #e8d6ab.

<details><summary>Its definition</summary>

```json
{
  "size": 3,
  "params": {
    "ripples": {
      "default": 9,
      "min": 1,
      "max": 40
    }
  },
  "colors": {
    "hollow": "#b79a6c",
    "sand": "#d6bd8c",
    "crest": "#e8d6ab"
  },
  "let": {
    "w": "fbm(@u * 3, @v * 3, 4, 0.5, 0, 3)",
    "r": "0.5 + 0.5 * sin((@v * max(1, round(@ripples)) + @w * 1.4) * $TAU)",
    "s": "noise2(@u * 120, @v * 120, 4, 120)"
  },
  "color": {
    "ramp": "@r * 0.8 + 0.1 + @s * 0.08",
    "stops": [
      [
        0,
        "@hollow"
      ],
      [
        0.5,
        "@sand"
      ],
      [
        1,
        "@crest"
      ]
    ]
  },
  "height": "@r * 0.02",
  "roughness": "0.97"
}
```

</details>

### `grass`

A mown lawn seen from standing height: greens in soft patches, with fine blades of lighter and darker green.

A tile is 3 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `patchy` | 0.5 | 0 | 1 | How uneven the lawn is. |

Colours: `dark` #2f5a26, `grass` #4a7a34, `light` #6f9a45, `dry` #8a8a4a.

<details><summary>Its definition</summary>

```json
{
  "size": 3,
  "params": {
    "patchy": {
      "default": 0.5,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "dark": "#2f5a26",
    "grass": "#4a7a34",
    "light": "#6f9a45",
    "dry": "#8a8a4a"
  },
  "let": {
    "a": "fbm(@u * 4, @v * 4, 4, 0.55, 0, 4)",
    "blade": "ridged(@u * 60, @v * 20, 3, 0.6, 2, 60, 20)",
    "dry": "smoothstep(0.55, 0.8, 0.5 + fbm(@u * 2, @v * 2, 3, 0.5, 9, 2)) * @patchy"
  },
  "color": {
    "mix": [
      {
        "ramp": "0.5 + @a * 0.5 * @patchy + (@blade - 0.6) * 0.7",
        "stops": [
          [
            0,
            "@dark"
          ],
          [
            0.5,
            "@grass"
          ],
          [
            1,
            "@light"
          ]
        ]
      },
      "@dry"
    ],
    "by": "@dry * 0.6"
  },
  "height": "@blade * 0.004",
  "roughness": "0.95"
}
```

</details>

### `rust`

Painted steel going to rust: smooth paint, eaten through in patches that are rough, orange at the edges and dark in the middle.

A tile is 1.5 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `eaten` | 0.45 | 0 | 1 | How much of the paint has gone. |

Colours: `paint` #5f7d86, `edge` #b5622b, `rust` #6b3a1e, `pit` #3a241a.

<details><summary>Its definition</summary>

```json
{
  "size": 1.5,
  "params": {
    "eaten": {
      "default": 0.45,
      "min": 0,
      "max": 1
    }
  },
  "colors": {
    "paint": "#5f7d86",
    "edge": "#b5622b",
    "rust": "#6b3a1e",
    "pit": "#3a241a"
  },
  "let": {
    "a": "0.5 + 0.5 * fbm(@u * 4, @v * 4, 5, 0.6, 0, 4)",
    "gone": "smoothstep(1 - @eaten - 0.05, 1 - @eaten + 0.05, @a)",
    "deep": "smoothstep(1 - @eaten, 1 - @eaten + 0.35, @a)",
    "pit": "billow(@u * 30, @v * 30, 3, 0.5, 3, 30)"
  },
  "color": {
    "mix": [
      "@paint",
      {
        "ramp": "@deep + (@pit - 0.3) * 0.4",
        "stops": [
          [
            0,
            "@edge"
          ],
          [
            0.5,
            "@rust"
          ],
          [
            1,
            "@pit"
          ]
        ]
      }
    ],
    "by": "@gone"
  },
  "height": "0 - @gone * (0.001 + @pit * 0.002)",
  "roughness": "0.3 + 0.65 * @gone"
}
```

</details>

### `fabric`

Woven cloth: threads over and under each other, in two colours for warp and weft.

A tile is 0.3 across. It gives its colours, its relief and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `threads` | 24 | 2 | 120 | How many threads cross a tile each way. |

Colours: `warp` #7a8aa0, `weft` #c9c3b4, `shade` #3c4350.

<details><summary>Its definition</summary>

```json
{
  "size": 0.3,
  "params": {
    "threads": {
      "default": 24,
      "min": 2,
      "max": 120
    }
  },
  "colors": {
    "warp": "#7a8aa0",
    "weft": "#c9c3b4",
    "shade": "#3c4350"
  },
  "let": {
    "n": "max(1, round(@threads / 2)) * 2",
    "over": "checker(@u * @n, @v * @n)",
    "fx": "fract(@u * @n)",
    "fy": "fract(@v * @n)",
    "round": "mix(sin(@fx * $PI), sin(@fy * $PI), @over)",
    "fuzz": "noise2(@u * @n * 4, @v * @n * 4, 1, @n * 4)"
  },
  "color": {
    "mix": [
      "@shade",
      {
        "mix": [
          "@warp",
          "@weft"
        ],
        "by": "@over"
      }
    ],
    "by": "0.35 + 0.65 * @round + @fuzz * 0.1"
  },
  "height": "@round * 0.0006",
  "roughness": "0.98"
}
```

</details>

### `checker`

Squares of two colours: the plainest pattern there is, and the one to start a new pattern from.

A tile is 1 across. It gives its colours and its roughness.

| Number | As it comes | From | To | What it changes |
| --- | ---: | ---: | ---: | --- |
| `count` | 4 | 2 | 64 | How many squares a tile holds each way (an even number). |

Colours: `one` #e8e4da, `two` #2c2f36.

<details><summary>Its definition</summary>

```json
{
  "size": 1,
  "params": {
    "count": {
      "default": 4,
      "min": 2,
      "max": 64
    }
  },
  "colors": {
    "one": "#e8e4da",
    "two": "#2c2f36"
  },
  "color": {
    "mix": [
      "@one",
      "@two"
    ],
    "by": "checker(@u * 2 * max(1, round(@count / 2)), @v * 2 * max(1, round(@count / 2)))"
  },
  "roughness": "0.6"
}
```

</details>

## Changing a kind

`params` changes its numbers and `colors` its colours, each by name; `seed` gives another of the same.

![brick as it comes, another seed, longer bricks, wider joints, other colours, all alike](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/pattern-changed.jpg)

Left to right:

1. brick as it comes: `set kind "brick"`
2. another seed: `set kind "brick"`, `set seed 7`
3. longer bricks, wider joints: `set kind "brick"`, `set params {"across":3,"courses":10,"mortar":0.025}`
4. other colours: `set kind "brick"`, `set colors {"dark":"#7d745f","brick":"#a39a80","light":"#c2b99c","mortar":"#5a564c"}`
5. all alike: `set kind "brick"`, `set params {"vary":0}`, `set colors {"mortar":"#e9e5da"}`

## Writing your own

Set `definition` instead of `kind`. Open any definition above for a start: each is what a scene would write.

    node /geo/veined geo:pattern
    set definition {"size": 2, "let": {"w": "fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)", "vein": "pow(abs(sin((@u * 2 + @v + @w) * $PI)), 0.35)"}, "color": {"ramp": "@vein", "stops": [[0, "#4c4b55"], [0.55, "#cdc8c0"], [1, "#f1eee7"]]}, "roughness": "0.12 + 0.25 * (1 - @vein)"}

An expression reads the place (`@u`, `@v` from 0 to 1 across a tile; `@x`, `@y` the same in scene units),
`@size`, `@seed`, `@t`, each of `params`, and each value named in `let`, in the order written. It can call:

| Function | Gives |
| --- | --- |
| `noise2(x, y)` | Smooth noise, from −1 to 1. |
| `fbm(x, y, octaves, gain)` | Noise summed over several scales, each finer and fainter: from −1 to 1. Clouds, blotches, grain. |
| `ridged(…)`, `billow(…)` | The same sum with sharp ridges, or with rounded billows: from 0 to 1. |
| `worley(x, y)` | The distance to the nearest of a scatter of points: round cells, pebbles, pits. |
| `worley2(x, y)` | 0 along the lines where two cells meet: joints, cracks, veins. |
| `cell(x, y)` | A number from 0 to 1 for the cell a place is in: a different shade for every stone. |
| `brick(x, y, length, height, mortar)` | How far a place is into its brick: 0 in a joint. |
| `brickid(x, y, length, height)` | A number from 0 to 1 for the brick a place is in. |
| `checker(x, y)` | 0 or 1, in squares. |
| `smoothstep(a, b, x)`, `step(edge, x)` | A soft or a hard edge at a value. |
| `mix(a, b, u)`, `clamp`, `fit`, `bias`, `gain` | Shaping a value. |
| `fract(x)`, `floor(x)`, `modulo(a, b)` | Repeating: stripes, rows, boards. |
| `rand(seed)` | A number from 0 to 1 for a whole number: a tone for each row or board. |

Each noise also takes a seed and a period. For a tile that repeats with no seam, give the period: the number of
units the tile holds, as in `fbm(@u * 8, @v * 8, 5, 0.5, 0, 8)`. The whole list, with every argument, is in the
specification under [Expressions](../SPEC.md#3-expressions).

## Clouds

`geo:clouds` is a layer of cloud: a pattern again, whose `alpha` is where there is cloud. It is drawn in the sky,
behind everything else, lit by the time of day, and casts no shadow.

    node /geo/sky geo:clouds
    set kind cumulus
    set coverage 0.5
    add geo
    name clouds
    connect /geo/sky/geometry /obj/clouds/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `kind` | `cumulus` | `cumulus`, `stratocumulus`, `altocumulus`, `cirrus`, `stratus`, `overcast`, or `definition` for a pattern of your own with an `alpha`. |
| `coverage` | the kind's own | How much of the sky it fills, from 0 to 1. |
| `softness` | the kind's own | How far its edges fade, from 0 to 1. |
| `height` | the kind's own | How high it floats, in scene units. |
| `scale` | 1 | Larger makes every cloud larger. |
| `seed` | 0 | Another sky of the same kind. |
| `wind`, `speed` | 270, 0 | Where the wind blows from, as a compass bearing, and how fast, in scene units a second: the layer drifts with the node's `time` input. |
| `opacity` | 1 | Thinner cloud, from 0 to 1. |
| `horizon` | the kind's own | From 0 to 1: how much of the layer holds to the horizon. At 0 it thins to nothing there, as scattered cloud does; at 1 it meets the horizon as one grey, as `stratus` and `overcast` do. |
| `reach` | 14 | How far the layer goes, in heights: at 14 it comes down to 4 degrees above the horizon. |
| `resolution` | 256 | The size of its image. |
| `colors` | | `lit` and `base`: the cloud in the light, and under its thick middle. |

### `cumulus`

![cumulus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-cumulus.jpg)

Fair-weather heaps: separate white clouds with firm edges and grey bases, with blue between them.

It floats at 1500, covers 0.4 of the sky and a tile of it is 6000 across. Colours: `lit` #ffffff, `base` #9aa2b0.

<details><summary>Its definition</summary>

```json
{
  "size": 6000,
  "params": {
    "coverage": {
      "default": 0.4,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.07,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#ffffff",
    "base": "#9aa2b0"
  },
  "let": {
    "big": "0.5 + 0.5 * fbm(@u * 3, @v * 3, 5, 0.55, 0, 3)",
    "puff": "1 - worley(@u * 6, @v * 6, 3, 6)",
    "d": "@big * 0.65 + @puff * 0.35 + 0.1 * fbm(@u * 24, @v * 24, 3, 0.5, 5, 24)",
    "edge": "0.86 - @coverage * 0.6",
    "thick": "smoothstep(@edge + 0.02, @edge + 0.2, @d)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "@thick * 0.85"
  },
  "alpha": "smoothstep(@edge - @softness, @edge + @softness * 0.3, @d)"
}
```

</details>

### `stratocumulus`

![stratocumulus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-stratocumulus.jpg)

Low rolls and patches packed close, grey underneath, with gaps of sky between the rolls.

It floats at 1800, covers 0.7 of the sky and a tile of it is 7000 across. Colours: `lit` #f4f5f7, `base` #8e96a3.

<details><summary>Its definition</summary>

```json
{
  "size": 7000,
  "params": {
    "coverage": {
      "default": 0.7,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.2,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#f4f5f7",
    "base": "#8e96a3"
  },
  "let": {
    "roll": "1 - worley(@u * 6, @v * 6, 1, 6)",
    "lump": "0.5 + 0.5 * fbm(@u * 5, @v * 5, 5, 0.55, 2, 5)",
    "d": "@roll * 0.55 + @lump * 0.45",
    "edge": "0.9 - @coverage * 0.6",
    "thick": "smoothstep(@edge, @edge + 0.25, @d)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "@thick * 0.9"
  },
  "alpha": "smoothstep(@edge - @softness, @edge + @softness * 0.4, @d)"
}
```

</details>

### `altocumulus`

![altocumulus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-altocumulus.jpg)

A high field of small white puffs in rows: a mackerel sky.

It floats at 4500, covers 0.55 of the sky and a tile of it is 9000 across. Colours: `lit` #ffffff, `base` #c3c9d3.

<details><summary>Its definition</summary>

```json
{
  "size": 9000,
  "params": {
    "coverage": {
      "default": 0.55,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.18,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#ffffff",
    "base": "#c3c9d3"
  },
  "let": {
    "puff": "1 - worley(@u * 22, @v * 22, 4, 22)",
    "field": "0.5 + 0.5 * fbm(@u * 3, @v * 3, 4, 0.5, 1, 3)",
    "wave": "0.5 + 0.5 * sin((@u * 9 + @v * 3 + fbm(@u * 2, @v * 2, 3, 0.5, 6, 2)) * $TAU)",
    "d": "@puff * (0.55 + 0.45 * @wave) * smoothstep(0.75 - @coverage, 1.05 - @coverage, @field)",
    "thick": "smoothstep(0.55, 0.9, @d)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "@thick * 0.25"
  },
  "alpha": "smoothstep(0.42 - @softness, 0.42 + @softness, @d) * 0.92"
}
```

</details>

### `cirrus`

![cirrus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-cirrus.jpg)

High thin streaks of ice, combed out by the wind: white, and sky showing through them.

It floats at 9000, covers 0.5 of the sky and a tile of it is 14000 across. Colours: `lit` #ffffff, `base` #e6eaf0.

<details><summary>Its definition</summary>

```json
{
  "size": 14000,
  "params": {
    "coverage": {
      "default": 0.5,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.3,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#ffffff",
    "base": "#e6eaf0"
  },
  "let": {
    "bend": "fbm(@u * 2, @v * 2, 3, 0.5, 3, 2) * 0.35",
    "streak": "ridged(@u * 3, (@v + @bend) * 20, 5, 0.6, 0, 3, 20)",
    "field": "0.5 + 0.5 * fbm(@u * 3, @v * 3, 4, 0.5, 7, 3)",
    "d": "@streak * smoothstep(0.85 - @coverage, 1.15 - @coverage, @field)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "@d"
  },
  "alpha": "smoothstep(0.45 - @softness, 0.45 + @softness, @d) * 0.7"
}
```

</details>

### `stratus`

![stratus](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-stratus.jpg)

A low even sheet: grey, featureless, thinning here and there to let a paler patch through.

It floats at 700, covers 0.9 of the sky and a tile of it is 12000 across. Colours: `lit` #dfe3e8, `base` #9aa1ac.

<details><summary>Its definition</summary>

```json
{
  "size": 12000,
  "params": {
    "coverage": {
      "default": 0.9,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.35,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#dfe3e8",
    "base": "#9aa1ac"
  },
  "let": {
    "d": "0.5 + 0.5 * fbm(@u * 3, @v * 3, 5, 0.5, 0, 3)",
    "edge": "0.85 - @coverage * 0.7",
    "thick": "smoothstep(@edge, @edge + 0.4, @d)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "@thick"
  },
  "alpha": "smoothstep(@edge - @softness, @edge + @softness * 0.5, @d)"
}
```

</details>

### `overcast`

![overcast](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-overcast.jpg)

A whole sky of cloud with no breaks: darker and lighter greys in slow swells.

It floats at 1200, covers 1 of the sky and a tile of it is 12000 across. Colours: `lit` #c4c9d1, `base` #7e8591.

<details><summary>Its definition</summary>

```json
{
  "size": 12000,
  "params": {
    "coverage": {
      "default": 1,
      "min": 0,
      "max": 1
    },
    "softness": {
      "default": 0.3,
      "min": 0.01,
      "max": 1
    }
  },
  "colors": {
    "lit": "#c4c9d1",
    "base": "#7e8591"
  },
  "let": {
    "d": "0.5 + 0.5 * fbm(@u * 4, @v * 4, 5, 0.55, 0, 4)",
    "low": "0.5 + 0.5 * fbm(@u * 2, @v * 2, 3, 0.5, 8, 2)"
  },
  "color": {
    "mix": [
      "@lit",
      "@base"
    ],
    "by": "smoothstep(0.25, 0.8, @d * 0.6 + @low * 0.4)"
  },
  "alpha": "mix(smoothstep(0.85 - @coverage * 0.7 - @softness, 0.85 - @coverage * 0.7, @d), 1, step(0.999, @coverage))"
}
```

</details>

### Through the day

The same clouds at dawn, noon, dusk and night: `set kind cumulus`, `set coverage 0.5`.

![cumulus at dawn](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-at-dawn.jpg)

![cumulus at noon](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-at-noon.jpg)

![cumulus at dusk](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-at-dusk.jpg)

![cumulus at night](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/clouds-at-night.jpg)

## Water

`geo:water` is a surface of water: a kind's waves move it, and a pattern is its colour and its ripples. It mirrors
the sky as sharply as the kind says.

    node /geo/bay geo:water
    set kind harbour
    set width 200
    set depth 120
    add geo
    name bay
    connect /geo/bay/geometry /obj/bay/geometry

| Setting | As it comes | Meaning |
| --- | --- | --- |
| `kind` | `lake` | `pond`, `pool`, `lake`, `river`, `harbour`, `sea`, or `definition` for water of your own. |
| `width`, `depth` | 40, 40 | How much water, about the origin. |
| `level` | 0 | How high its surface lies. |
| `calm` | 1 | Multiplies the height of every wave: 0 is flat, 2 is rough. |
| `wind` | 0 | Turns the waves and the flow by so many degrees. |
| `cuts` | 64 | How finely the surface is cut along its longer side, to follow the waves. |
| `seed`, `resolution`, `params`, `colors` | | As for a pattern. A kind's colours are `deep` and `shallow`. |

The waves run with the node's `time` input. The edge of the water stays at its level, to meet a bank.

### `pond`

![pond](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-pond.jpg)

Still water in a garden: dark and green, nearly a mirror, with the faintest ripple.

It has no waves.

Colours: `deep` #1f3a33, `shallow` #3b5a4a. Its ripples slide toward 90° at 0.03 a second.

### `pool`

![pool](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-pool.jpg)

A swimming pool: clear pale blue over a light floor, with small quick ripples.

| Wave | Crest to crest | Height | Runs toward |
| ---: | ---: | ---: | ---: |
| 1 | 1.6 | 0.012 | 70° |
| 2 | 0.9 | 0.007 | 200° |

Colours: `deep` #3aa0c0, `shallow` #7fd0e0. Its ripples slide toward 70° at 0.08 a second.

### `lake`

![lake](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-lake.jpg)

Open fresh water under a light wind: blue-grey, with low waves a few steps apart.

| Wave | Crest to crest | Height | Runs toward |
| ---: | ---: | ---: | ---: |
| 1 | 6 | 0.07 | 80° |
| 2 | 3.4 | 0.04 | 115° |
| 3 | 1.9 | 0.02 | 50° |

Colours: `deep` #20435a, `shallow` #3c6f86. Its ripples slide toward 85° at 0.25 a second.

### `river`

![river](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-river.jpg)

A river: brown-green water sliding one way, its surface drawn out along the current.

| Wave | Crest to crest | Height | Runs toward |
| ---: | ---: | ---: | ---: |
| 1 | 4 | 0.03 | 90° |
| 2 | 1.7 | 0.015 | 70° |

Colours: `deep` #3a4a35, `shallow` #66754f. Its ripples slide toward 90° at 1.2 a second.

### `harbour`

![harbour](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-harbour.jpg)

Sheltered salt water: grey-green, in short steep chop from every side.

| Wave | Crest to crest | Height | Runs toward |
| ---: | ---: | ---: | ---: |
| 1 | 5 | 0.1 | 60° |
| 2 | 3.2 | 0.07 | 140° |
| 3 | 2.1 | 0.045 | 20° |
| 4 | 7.5 | 0.08 | 100° |

Colours: `deep` #1e3d44, `shallow` #3f6a68. Its ripples slide toward 75° at 0.35 a second.

### `sea`

![sea](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/water-sea.jpg)

Open sea: deep blue, in a long swell with smaller waves crossing it.

| Wave | Crest to crest | Height | Runs toward |
| ---: | ---: | ---: | ---: |
| 1 | 46 | 0.8 | 95° |
| 2 | 27 | 0.42 | 70° |
| 3 | 15 | 0.22 | 125° |
| 4 | 8.5 | 0.12 | 55° |
| 5 | 5 | 0.07 | 150° |

Colours: `deep` #0f2f4c, `shallow` #2b607c. Its ripples slide toward 90° at 0.6 a second.

## Skies

A sky by name is the weather in one line: how strong the sun is, how thick the air, and the cloud overhead.

    world origin 37.7749 -122.4194 10
    world datetime 2026-06-18T16:30:00-07:00
    include skies/broken.vim3d

The time of day stays the scene's own, from `world datetime`, so every sky has its dawn, noon, dusk and night.

Each sky is a small scene file, listed with it below: `world` lines for the sun, the light of the sky and the
haze, then a `geo:clouds` node and an object for each layer of cloud. `vim3d-cli` and `vim3d-blender` know them by
name, so the file need not be there. To change a sky, write `world` lines after the include (the last one of a
kind wins), set its clouds (they are `/geo/sky-NAME`, or `/geo/sky-NAME-1` and `-2` where there are two layers),
or copy its file beside your scene as `skies/NAME.vim3d` and edit it: a file that is there is used first.

| Sky | Sun | Light of the sky | Haze | Cloud |
| --- | ---: | ---: | --- | --- |
| [`clear`](#sky-clear) | 1 | 1 | none | none |
| [`fair`](#sky-fair) | 1 | 1 | none | `cumulus` 0.35, `cirrus` 0.35 |
| [`hazy`](#sky-hazy) | 0.75 | 1.1 | 0.0012 a unit, thinning over 400 | `cirrus` 0.55 |
| [`mackerel`](#sky-mackerel) | 0.85 | 1 | none | `altocumulus` 0.6 |
| [`broken`](#sky-broken) | 0.55 | 0.95 | none | `stratocumulus` 0.7 |
| [`overcast`](#sky-overcast) | 0.12 | 0.85 | 0.0004 a unit, thinning over 600 | `overcast` |
| [`mist`](#sky-mist) | 0.18 | 0.8 | 0.012 a unit, thinning over 60 | `stratus` 0.9 |
| [`storm`](#sky-storm) | 0.05 | 0.5 | 0.0008 a unit, thinning over 500 | `overcast`, `stratocumulus` 0.6 |

Sun and light multiply the scene's own (`world sun intensity`, `world sky intensity`); the number after a cloud is
its coverage.

### Sky: `clear`

![clear](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-clear.jpg)

Not a cloud: a strong sun, hard shadows and clear air to the horizon. [`skies/clear.vim3d`](skies/clear.vim3d):

    # clear: Not a cloud: a strong sun, hard shadows and clear air to the horizon.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 1
    world sky intensity 1
    world haze density 0
    world haze height 0
    world haze color 1 1 1

### Sky: `fair`

![fair](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-fair.jpg)

A fine day: scattered cumulus under a few wisps of cirrus, and a sun that is seldom covered. [`skies/fair.vim3d`](skies/fair.vim3d):

    # fair: A fine day: scattered cumulus under a few wisps of cirrus, and a sun that is seldom covered.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 1
    world sky intensity 1
    world haze density 0
    world haze height 0
    world haze color 1 1 1
    
    node /geo/sky-fair-1 geo:clouds
    set kind cumulus
    set coverage 0.35
    add geo
    name sky-fair-1
    connect /geo/sky-fair-1/geometry /obj/sky-fair-1/geometry
    
    node /geo/sky-fair-2 geo:clouds
    set kind cirrus
    set coverage 0.35
    set opacity 0.7
    add geo
    name sky-fair-2
    connect /geo/sky-fair-2/geometry /obj/sky-fair-2/geometry

### Sky: `hazy`

![hazy](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-hazy.jpg)

Warm, still air: the distance pales into haze, the sun is softened and the sky is milky with high cloud. [`skies/hazy.vim3d`](skies/hazy.vim3d):

    # hazy: Warm, still air: the distance pales into haze, the sun is softened and the sky is milky with high cloud.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.75
    world sky intensity 1.1
    world haze density 0.0012
    world haze height 400
    world haze color 0.86 0.87 0.88
    
    node /geo/sky-hazy geo:clouds
    set kind cirrus
    set coverage 0.55
    set opacity 0.8
    add geo
    name sky-hazy
    connect /geo/sky-hazy/geometry /obj/sky-hazy/geometry

### Sky: `mackerel`

![mackerel](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-mackerel.jpg)

A mackerel sky: rows of small high cloud from one side to the other, with the sun coming through them. [`skies/mackerel.vim3d`](skies/mackerel.vim3d):

    # mackerel: A mackerel sky: rows of small high cloud from one side to the other, with the sun coming through them.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.85
    world sky intensity 1
    world haze density 0
    world haze height 0
    world haze color 1 1 1
    
    node /geo/sky-mackerel geo:clouds
    set kind altocumulus
    set coverage 0.6
    add geo
    name sky-mackerel
    connect /geo/sky-mackerel/geometry /obj/sky-mackerel/geometry

### Sky: `broken`

![broken](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-broken.jpg)

More cloud than sky: lumpy stratocumulus with gaps of blue, and a sun that is in and out. [`skies/broken.vim3d`](skies/broken.vim3d):

    # broken: More cloud than sky: lumpy stratocumulus with gaps of blue, and a sun that is in and out.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.55
    world sky intensity 0.95
    world haze density 0
    world haze height 0
    world haze color 1 1 1
    
    node /geo/sky-broken geo:clouds
    set kind stratocumulus
    set coverage 0.7
    add geo
    name sky-broken
    connect /geo/sky-broken/geometry /obj/sky-broken/geometry

### Sky: `overcast`

![overcast](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-overcast.jpg)

Grey from edge to edge: flat, even light with barely a shadow. [`skies/overcast.vim3d`](skies/overcast.vim3d):

    # overcast: Grey from edge to edge: flat, even light with barely a shadow.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.12
    world sky intensity 0.85
    world haze density 0.0004
    world haze height 600
    world haze color 0.38 0.4 0.42
    
    node /geo/sky-overcast geo:clouds
    set kind overcast
    add geo
    name sky-overcast
    connect /geo/sky-overcast/geometry /obj/sky-overcast/geometry

### Sky: `mist`

![mist](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-mist.jpg)

Low cloud down to the rooftops and mist under it: things a street away are pale, and further off are gone. [`skies/mist.vim3d`](skies/mist.vim3d):

    # mist: Low cloud down to the rooftops and mist under it: things a street away are pale, and further off are gone.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.18
    world sky intensity 0.8
    world haze density 0.012
    world haze height 60
    world haze color 0.36 0.38 0.4
    
    node /geo/sky-mist geo:clouds
    set kind stratus
    set coverage 0.9
    add geo
    name sky-mist
    connect /geo/sky-mist/geometry /obj/sky-mist/geometry

### Sky: `storm`

![storm](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-storm.jpg)

Before the rain: a low, dark ceiling of cloud, and the day turned almost to dusk. [`skies/storm.vim3d`](skies/storm.vim3d):

    # storm: Before the rain: a low, dark ceiling of cloud, and the day turned almost to dusk.
    world sky on
    world sky lighting on
    world sun on
    world sun intensity 0.05
    world sky intensity 0.5
    world haze density 0.0008
    world haze height 500
    world haze color 0.1 0.11 0.13
    
    node /geo/sky-storm-1 geo:clouds
    set kind overcast
    set colors {"lit":"#767b84","base":"#3a3e46"}
    add geo
    name sky-storm-1
    connect /geo/sky-storm-1/geometry /obj/sky-storm-1/geometry
    
    node /geo/sky-storm-2 geo:clouds
    set kind stratocumulus
    set coverage 0.6
    set height 700
    set horizon 1
    set colors {"lit":"#5f646d","base":"#2c3037"}
    add geo
    name sky-storm-2
    connect /geo/sky-storm-2/geometry /obj/sky-storm-2/geometry

### At other times of day

![broken at dawn](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-broken-at-dawn.jpg)

![mackerel at dusk](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-mackerel-at-dusk.jpg)

![fair at night](https://raw.githubusercontent.com/vim3d/gallery/main/catalog/patterns/sky-fair-at-night.jpg)
