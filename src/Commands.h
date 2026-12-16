#ifndef COMMANDS_H
#define COMMANDS_H

/* Every command vim3d knows, in one table: what it is called, what it takes, what it needs as the
 * current object, and what runs it. Running a line, checking it (strict mode and --check), help, and
 * docs/commands.md all read this table, so they cannot disagree.
 *
 * A signature is one or more forms, separated by " | ". A form is a list of:
 *
 *   NAME      the name of an object that exists          FLOAT  a number
 *   CHANNEL   the name of a channel that exists          INT    a whole number
 *   CAMERA    the name of a camera that exists           PATH   a file that is there
 *   NEWNAME   a name nothing else has                    DIR    a folder that is there
 *   PARAM     a value that can move (tx, ..., shine)     OUT    a file to write
 *   WORD      any one word                               TEXT   the rest of the line (one word or more)
 *   word      that word itself                            (a|b)  one of those words
 *   [ ... ]   what is inside, or nothing                  X*     any number of X, none included
 *   {camera}  at the start of a form: that form needs a camera, whatever the command needs
 */

#include <stdio.h>
#include <vector>
#include "Packages.h"

typedef void (*Handler)(vector<String> args);

struct Command {
    const char *name;
    /* other names for it, separated by spaces */
    const char *aliases;
    const char *signature;
    /* what must be current: "" nothing, any, object, geo, light, camera, or kinds joined by | */
    const char *needs;
    Handler run;
    /* its number in OpTypes.h, or -1 */
    int op;
    /* the line is kept in the current object's history (written out by save) */
    bool history;
    /* part of the scene format (docs/LEGACY-SPEC.md); the others are known but not checked */
    bool core;
    /* writes or quits: not run by vim3d --check */
    bool output;
    const char *summary;
};

namespace Commands {
    extern const Command TABLE[];
    extern const int COUNT;

    /* the command with this name or alias, or NULL */
    const Command *find(const String &word);
    /* NAME FLOAT ... as written: "name signature" */
    String usage(const Command &command);
    /* a problem with running `command args` now, or "" when there is none; `later` skips what must be
       current, for a command that runs at a frame (at) */
    String check(const Command &command, const vector<String> &args, bool later);
    /* the table as Markdown, for docs/commands.md */
    void markdown(FILE *out);
    /* the core commands as JSON, for the web viewer's command palette (js/packages/threejs/src/command-table.ts) */
    void json(FILE *out);
    /* the words of a line: spaces and tabs between them, a leading : and a trailing CR or LF ignored,
       "double quotes" around a word with spaces, # after a space (or first) starting a comment */
    vector<String> words(const String &line, vector<bool> *quoted = NULL);
    vector<String> operandKinds(const Command *command, const vector<String> &args);
    String spec2Operand(const String &word, const String &kind = String());
    String quoteWord(const String &word);
}

#endif
