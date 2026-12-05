#ifndef CHECK_H
#define CHECK_H

/* Strict mode: each line of a scene checked before it runs.
 *
 * Off by default, so scenes run as they always have. `vim3d --check FILE` turns
 * it on and runs nothing that draws, records, exports or quits; a scene line
 * `strict` turns it on for the rest of that run. Each problem is printed as
 * `FILE:LINE: message`; a run with problems exits 2.
 */

#include <vector>
#include "Packages.h"


namespace Check {
    /* checking each line */
    extern bool on;
    /* --check: look, but draw, record, export and quit nothing */
    extern bool dry;
    extern int problems;
    /* where the line being read is */
    extern String file;
    extern int line;
    /* lines written in Spec 2 (docs/SPEC-2.md), which this reader does not run */
    extern int spec2;

    void report(const String &message);
    void markBegin();
    void unclosedBegin();
    /* a command line about to run; false when it should not run */
    bool command(const String &name, const vector<String> &args);
    /* a point between `begin` and `end` */
    void point(const vector<String> &tokens);
    /* a file the scene names, read from where vim3d started */
    bool exists(const String &path);
    /* a run with problems stops here, with exit 2 */
    void stopIfProblems(const char *before);
}

#endif
