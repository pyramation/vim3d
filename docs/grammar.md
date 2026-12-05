# The scene grammar

This page is for writing a Vim3D scene reader in another language. It gives the
exact syntax of a scene, how `include`, `repeat` and `define` expand, and how a
command's arguments are written. [SPEC.md](SPEC.md) says what each command
*does*; [commands.md](commands.md) lists every command.

A scene is read in four layers. Each layer's output feeds the next one, and the
[conformance suite](../conformance) holds the expected output for each
layer. An implementation can stop at any layer and still be tested against it.

| Layer | Input → output | Reference | Suite file |
| --- | --- | --- | --- |
| 1. Words | a line of text → its words | `Commands::words` | `.expand` |
| 2. Expansion | a file → the ordered lines that run, each with its file and line | `vim3d --expand` | `.expand` |
| 3. Commands | each line → a command and arguments that fit its signature | `vim3d --check` | `.check` |
| 4. Running | the commands → objects, materials, lights, camera, per frame | Legacy: native `export … quit`; v2: [evaluation specification](evaluation.md) | `.json` |

Layers 1 to 3 are syntax: a parser can do them with no geometry. Layer 4 is
the meaning of the commands. Native exports are the compatibility reference,
not the authority for Vim3D 2.0.

The grammars below use EBNF (ISO 14977): `,` joins, `|` chooses, `[ ]` is
optional, `{ }` repeats zero or more times, `-` excludes.

## 1. Lines

```ebnf
file     = { { byte - LF } , LF } , [ unterminated line ] ;
unterminated line = byte - LF , { byte - LF } ;
```

- A file is bytes; Vim3D does not decode UTF-8. If a line contains a NUL
  byte, the NUL and the rest of that line are ignored.
- There is no syntax limit on line length. LF ends a physical line; a final
  line without LF is still read. CR does not end a line by itself.
- Physical lines are numbered from 1 in the file they are written in.

## 2. Words

```ebnf
line text = lead , { blank } , { word , { blank } } , [ comment ] ;
lead      = { " " | TAB | ":" } ;              (* only at the start of the line *)
blank     = " " | TAB | CR | LF ;
comment   = "#" , { byte } ;                   (* a # where a word would start *)
word      = quoted | bare ;
quoted    = '"' , { byte - '"' } , [ '"' ] ;
bare      = byte - blank - '"' - "#" , { byte - blank } ;
```

- Any mix of spaces, tabs and colons at the start of a line is skipped, so
  `  ::m 1 2 3` is `m 1 2 3`. A colon anywhere else is part of a word.
- A `#` that starts a word ends the line. Inside a word it is a letter: `1#2`
  is one word.
- A `"` that starts a word begins a quoted word, which ends at the next `"`. The
  quotes are not part of the word, and it may hold spaces, tabs and `#`. `""` is
  an empty word. A quoted word with no closing quote runs to the end of the
  line, CR and LF included.
- After a quoted word, the next word may start at once: `"a"b` is `a`, `b`.
- A `"` inside a bare word is a letter: `a"b c"` is `a"b`, `c"`.
- A line with no words (blank, or only a comment) does nothing.

The first word is the line's **command**; the rest are its **arguments**.

## 3. Versions

```ebnf
scene    = { empty line } , [ version line ] , { line } ;
version line = "vim3d" , ( "1" | "2" ) ;
```

- The version line is the first line with words, if its first word is
  `vim3d`. That line is skipped. With exactly one more word, `1` or `2`, it sets
  the version; anything else is a problem, and the file is version 1.
- With no version line, a file is version 1.
- A `vim3d` line anywhere later is a problem and is dropped, in either version.
- Each file has its own version: a version 2 file may include a version 1 file.
- The per-file version controls expansion. Separately, the root header
  selects [evaluation semantics](evaluation.md#1-versions-and-authority):
  absent or `vim3d 1` is legacy; `vim3d 2` is v2. An include's header
  does not change the root evaluator. The native engine recognizes version 2
  expansion but still uses legacy evaluation.

## 4. Expansion

Expansion turns a file into a list of **lines that run**, in order. Each one
keeps its words and the file and line number it was **written** at: a line from
an include, a repeat or a define body keeps the place it was written, not the
place it was called.

```ebnf
block    = opener , { line } , "end" ;
opener   = "repeat" , ... | "define" , ... | "begin" , ... ;
```

A block's `end` is found by counting: from the opening line, each later line
whose first word is `repeat`, `begin` or `define` opens one more, and each
`end` closes one. Only first words count. `begin … end` (a curve; see
SPEC §6) is counted too, but it is not expanded: its lines run as they are.

Expanding lines `L[from..to)` of a file of version `v`, inside a repeat whose
count is `index` (none outside a repeat):

1. If `index` is set, every `$i` in the line's **text** becomes `index` in
   decimal, before the line is split into words. This includes a `$i` inside
   a quoted word or a comment.
2. Split the line into words (§2). `first` is the first word.
3. `include PATH` (version 2): exactly two words, or it is a problem. The path
   is `PATH` if it starts with `/`, else the including file's folder (all
   of its name up to and including its last `/`) joined to `PATH` as text, with
   no `.` or `..` resolved. The file is expanded here, from its own version
   line. A missing file is a problem. When 17 includes are open, an
   include is a problem and is skipped.
4. `repeat N` (version 2): exactly two words, and `N` a base-10 whole number
   from 0 through 9,223,372,036,854,775,807 (the maximum signed 64-bit
   integer). The argument must contain at least one digit and be consumed in
   full by C `strtol`. An invalid count is a problem and the body runs 0 times.
   The body (to its `end`) is expanded `N` times with `index` 0 … N-1. A missing
   `end` is a problem, and the body runs to the end of the range. A nested
   repeat's body sees only its own `$i`, but its `repeat` line is the outer
   body's, so `repeat $i` works.
5. `define NAME P1 P2 … ` (version 2): its body (to its `end`) is stored, and
   nothing runs. `NAME` is a problem if it is a command or an alias, `include`,
   `repeat`, `define` or `vim3d`, already defined, or not a **plain name**
   (letters, digits and `_` only, ASCII). Each `P` must be a plain name and
   named once. A define with no matching `end` is a problem and is not stored,
   just like a define with an invalid name or parameters. The body is the
   **source** lines, before step 1, so a `$i` in a body is never the repeat's
   count. The table of defines is one for the whole run: a define made in an
   included file, or in a scene run earlier with `load`, is known after it.
   A second define of a name, even the same define run again by a repeat, is a
   problem, and the first one stays.
6. A line whose `first` is a defined name is a **call**, in any version. It must
   have exactly as many arguments as the define has parameters, or it is a
   problem and is dropped. A call to a define that is being expanded now is a
   problem (`define a calls itself: a -> b -> a`) and is dropped. Otherwise,
   in each body line, each `$P` becomes its argument word, one parameter at a
   time, longest parameter name first. An argument holding a space goes back in
   with quotes around it. Text already put in for one parameter is not searched
   again for that parameter, but it may be by a later one. The body is then
   expanded from step 1, with no `index`, at the version of the file the call
   is in.
7. `include`, `repeat` or `define` in a version 1 file is a problem and the line
   is dropped; the lines after it, up to its `end`, are read as plain lines.
   `vim3d` is a problem and is dropped (§3).
8. Any other line with words is a line that runs.

A problem is reported as `FILE:LINE: message`, using the source file and
physical line of the offending text, even after expansion. A block with no
matching `end` is reported at its opener. Problems do not stop expansion.
When problems are not being checked, they are silent, and the line is still dropped.

`vim3d --expand scene` prints each line that runs as
`FILE:LINE<TAB>word<TAB>word…` and its problems on stderr. It exits 2 if any
were found, else 0. Nothing is run or drawn.

## 5. Commands

Each line that runs is looked up by its first word, in the command table
(`src/Commands.cpp`, listed in [commands.md](commands.md)), names and aliases
alike. Words are case sensitive: `zNear` is an alias, and `ZNEAR` is not a
command. A first word that is no command does nothing, or is a problem in
strict mode.

Two kinds of line are not commands:

- Between `begin` and `end`, a line is a **point**: one, two or three numbers,
  `Y`, `X Z` or `X Y Z` (SPEC §6).
- `at FRAME COMMAND …` holds a command that is read and checked now, but runs
  when the frame clock reaches `FRAME`.

The **Takes** column of [commands.md](commands.md) is each native command's
signature, in this grammar. V2 adds the commands and operand forms defined
in the [evaluation specification](evaluation.md).

```ebnf
signature = form , { " | " , form } ;
form      = [ "{camera}" , " " ] , items ;
items     = [ item , { " " , item } ] ;
item      = term , [ "*" ] ;
term      = type | keyword | choice | "[" , items , "]" ;
choice    = "(" , keyword , { "|" , keyword } , ")" ;
type      = "NAME" | "NEWNAME" | "CHANNEL" | "CAMERA" | "PARAM" | "FLOAT" | "INT"
          | "PATH" | "DIR" | "OUT" | "WORD" | "TEXT" ;
keyword   = word without spaces or signature punctuation ;
```

A line fits a command if its arguments match one of the forms, all of them
used. A word fits a type when:

| Type | The word |
| --- | --- |
| `FLOAT` | is all one C `strtod` number: `1`, `-0.5`, `1e3`, `.5` |
| `INT` | is all one base-10 C `strtol` number: `3`, `-2`, `+4` |
| `NAME` | names an object that exists when the line runs |
| `CHANNEL`, `CAMERA` | names a channel, or a camera, that exists |
| `NEWNAME` | names nothing yet |
| `PARAM` | is one of the parameters in commands.md |
| `PATH`, `DIR` | is a file, or a folder, read from the folder Vim3D started in |
| `OUT` | is any word: a file to write |
| `WORD`, `TEXT` | is any word; `TEXT*` is the rest of the line |

`NAME`, `CHANNEL`, `CAMERA`, `NEWNAME`, `PATH` and `DIR` depend on what came
before, so they are checked as the lines run, in order. The **Needs current**
column is checked the same way. A reader that only parses can accept any word
for them.

## 6. Running

For legacy behavior, see [SPEC.md](SPEC.md) §2 to §9. The reference output
for the native compatibility suite is `export FILE 3 quit` (see
[export.md](export.md)). For v2, the
[evaluation specification](evaluation.md) defines frame order, channels,
expressions, graph dependencies and output. A v2 engine need not reproduce
legacy native exports.

## 7. The conformance suite

[`conformance/`](../conformance) is a test suite for any implementation:

- `conformance/cases/` has small scenes, one for each rule on this page.
- `conformance/expected/cases/` and `conformance/expected/scenes/` hold the
  expected output for those scenes and for the bundled scenes in
  `scenes/`.
- `NAME.expand` and `NAME.check` hold stdout, then `--- stderr`, the problems, then
  `--- exit N`.
- `NAME.json` is a 3-frame export. Numbers are compared to within 1e-6.

`conformance/run.sh [BIN]` runs a binary over the suite and compares the
output with the expected files. `conformance/run.sh src/vim3d --update`
rewrites expected files from the native engine. The cases run from
`conformance/cases`, and the bundled scenes from the repository root, as their
paths expect.

An implementation in another language can use the expected files directly. It
conforms at a layer if it gives the same lines that run, the same problems at
the same `FILE:LINE` (the message text is the native engine's, in English),
and the same export.

V2 evaluation fixtures belong in a separate `conformance/v2/` tree, with
expectations defined by the [v2 specification](evaluation.md#7-core-contract-and-conformance).
The native runner does not generate or update them.

[`@vim3d/parser`](../js/packages/vim3d-parser) implements layers 1–3 with
[Peggy](../js/packages/vim3d-parser/src/grammar/vim3d.peggy) and TypeScript.
Its Jest suite runs every `.expand` and `.check` case against the expected
output, excluding runtime-only diagnostics. The suite also runs the fixtures in
`conformance/parser-cases/`; older native engines can hang on those repeat
counts, so they are not run by the native runner. The parser does not render
frames, so the `.json` cases apply to the engine, not the parser.
