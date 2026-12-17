#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <stdarg.h>
#include "Check.h"
#include "Scene.h"

namespace Check {

bool on = false;
bool dry = false;
int problems = 0;
String file = String("scene");
int line = 0;
/* checking a command that runs later (at): what is current then is not known now */
static bool later = false;
static String beginFile;
static int beginLine;
static bool pendingBegin;

static void reportAt(const String &file, int line, const String &message) {
    problems++;
    fprintf(stderr, "%s:%d: %s\n", file.c_str(), line, message.c_str());
}

void report(const String &message) {
    reportAt(file, line, message);
}

void markBegin() {
    beginFile = file;
    beginLine = line;
    pendingBegin = true;
}

void unclosedBegin() {
    if (!pendingBegin) return;
    reportAt(beginFile, beginLine, "begin with no end");
    pendingBegin = false;
}

bool exists(const String &path) {
    struct stat held;
    return stat(path.c_str(), &held) == 0;
}

void stopIfProblems(const char *before) {
    if (problems > 0) {
        fprintf(stderr, "%s: %d problem%s%s%s\n", file.c_str(), problems, problems == 1 ? "" : "s",
                before ? ", so not " : "", before ? before : "");
        exit(2);
    }
}

namespace {

bool number(const String &s) {
    if (s.empty()) return false;
    char *end = NULL;
    strtod(s.c_str(), &end);
    return end && *end == '\0';
}

Generic *named(const String &name) { return Scene::getObjectByName(Scene::allObjects, name); }

bool among(const char *s, ...) {
    va_list words;
    va_start(words, s);
    bool found = false;
    for (const char *w = va_arg(words, const char *); w; w = va_arg(words, const char *))
        if (!strcmp(s, w)) found = true;
    va_end(words);
    return found;
}

bool oneOf(const String &s, const char *const *words) {
    for (int i = 0; words[i]; i++) if (s == words[i]) return true;
    return false;
}

const char *PARAMS[] = {"tx", "ty", "tz", "rx", "ry", "rz", "diffr", "diffg", "diffb", "diffa", "specr", "specg",
                        "specb", "speca", "ambr", "ambg", "ambb", "amba", "shine", "lookat", "pos", "update", NULL};

/* The commands that are not part of the format: known, so not wrong, but not checked either. */
const char *OTHER[] = {"Vexplore", "Sexplore", "draw", "clear", "clearall", "h", "help", "ls", "list", "minfo",
                       "pinfo", "history", "hinfo", "tree", "save", "write", "render", "raytrace", "geo", "poly",
                       "convert", "eval", "testing", "cloth", "channel", "chan", "c", "normalmap", "invertNormals",
                       "refl", "reflection", "refraction", "server", "connect", "send", "obj", "object", "delete",
                       NULL};

struct Checker {
    const String &name;
    const vector<String> &args;
    bool fine;

    Checker(const String &n, const vector<String> &a) : name(n), args(a), fine(true) {}

    void wrong(const String &message) {
        report(message);
        fine = false;
    }
    String usage(const char *how) { return name + String(": ") + how; }
    /* the count of arguments is one of those given (-1 ends the list) */
    bool count(const char *how, int a, int b = -2, int c = -2, int d = -2, int e = -2) {
        int n = (int) args.size();
        if (n == a || n == b || n == c || n == d || n == e) return true;
        wrong(usage(how));
        return false;
    }
    bool between(const char *how, int low, int high) {
        int n = (int) args.size();
        if (n >= low && n <= high) return true;
        wrong(usage(how));
        return false;
    }
    void numbers(unsigned int from, unsigned int to = 1000) {
        for (unsigned int i = from; i < args.size() && i < to; i++)
            if (!number(args[i])) wrong(name + String(": '") + args[i] + "' is not a number");
    }
    Generic *object(unsigned int i) {
        if (i >= args.size()) return NULL;
        Generic *o = named(args[i]);
        if (!o) wrong(name + String(": nothing is named '") + args[i] + "'");
        return o;
    }
    void param(unsigned int i) {
        if (i < args.size() && !oneOf(args[i], PARAMS))
            wrong(name + String(": '") + args[i] + "' is not a value that can move (tx, ty, tz, rx, ry, rz, "
                  "diffr ... amba, shine)");
    }
    void readable(unsigned int i) {
        if (i < args.size() && !exists(args[i]))
            wrong(name + String(": no file '") + args[i] + "' (read from the folder vim3d started in)");
    }
    void current(const char *what, bool ok) {
        if (!ok && !later) wrong(name + String(": the current object is not ") + what);
    }
};

}  // namespace

void point(const vector<String> &tokens) {
    if (tokens.size() < 1 || tokens.size() > 3) {
        report(String("a point between begin and end is X Y Z, X Z or Y"));
        return;
    }
    for (unsigned int i = 0; i < tokens.size(); i++)
        if (!number(tokens[i])) report(String("'") + tokens[i] + "' in a point is not a number");
}

bool command(const String &name, const vector<String> &args) {
    Checker k(name, args);
    for (unsigned int i = 0; i < args.size(); i++)
        if (args[i].find('\r') != String::npos || args[i].find('\t') != String::npos)
            k.wrong(String("a tab or a carriage return in the line: use spaces and LF line endings"));
    if (name.find('\r') != String::npos || name.find('\t') != String::npos) {
        report(String("a tab or a carriage return in the line: use spaces and LF line endings"));
        return false;
    }
    Generic *sel = Scene::selected;

    if (name == "add") {
        const char *kinds[] = {"light", "cam", "camera", "geo", "cube", "grid", "sphere", "ellipse", "ellipseFace",
                               "circle", "circleFace", "ring", "channel", NULL};
        if (!k.between("add <light|camera|geo|cube|grid|sphere> [numbers]", 1, 6)) return false;
        if (!oneOf(args[0], kinds)) k.wrong(String("add: '") + args[0] + "' is not something to add");
        else if (among((args[0]).c_str(), "light", "cam", "camera", "geo", "cube", NULL) && args.size() != 1)
            k.wrong(String("add ") + args[0] + " takes nothing more");
        else if (args[0] == "sphere" && args.size() > 4) k.wrong(String("add sphere [R] | [W H] [DETAIL]"));
        k.numbers(1);
    } else if (name == "name") {
        if (k.count("name <name>", 1)) {
            if (!sel) k.wrong(String("name: nothing is current to name"));
            else if (Scene::nameExists(Scene::allObjects, args[0]) && sel->name != args[0])
                k.wrong(String("name: '") + args[0] + "' is taken");
        }
    } else if (name == "s" || name == "select") {
        if (k.count("s <name>", 1)) k.object(0);
    } else if (name == "m" || name == "translate" || name == "mv" || name == "position") {
        if (k.count("<x> <y> <z>", 3)) k.numbers(0);
        k.current("an object or a camera", isObject(sel));
    } else if (name == "up") {
        if (k.count("up <x> <y> <z>", 3)) k.numbers(0);
        k.current("a camera (s Cam0)", isCamera(sel));
    } else if (name == "rotate") {
        if (k.count("rotate <degrees> <x> <y> <z>", 4)) k.numbers(0);
        k.current("geometry or a light", isGeo(sel) || isLight(sel));
    } else if (name == "scale") {
        if (k.count("scale <x> <y> <z>", 3)) k.numbers(0);
        k.current("geometry", isGeo(sel));
    } else if (name == "matrix") {
        if (k.count("matrix <16 numbers>", 16)) k.numbers(0);
        k.current("an object", isObject(sel));
    } else if (name == "diffuse" || name == "specular" || name == "ambient" || name == "emission") {
        if (k.count("<r> <g> <b> <a>, each 0 to 1", 4)) k.numbers(0);
        k.current("geometry or a light", isGeo(sel) || isLight(sel));
    } else if (name == "shininess" || name == "refraction") {
        if (k.count("<amount>", 1)) k.numbers(0);
    } else if (name == "compute") {
        if (k.count("compute [smooth]", 0, 1) && args.size() == 1 && args[0] != "smooth")
            k.wrong(String("compute: '") + args[0] + "': compute takes nothing, or smooth");
        k.current("geometry with polygons", isGeo(sel));
    } else if (name == "file" || name == "open" || name == "o") {
        if (k.count("file <file.obj>", 1)) k.readable(0);
    } else if (name == "texture") {
        if (k.count("texture <file>", 1)) k.readable(0);
    } else if (name == "load") {
        if (k.count("load <scene> | load channel <file>", 1, 2)) {
            if (args.size() == 2 && args[0] != "channel") k.wrong(String("load: only channel takes a second word"));
            else k.readable(args.size() - 1);
        }
    } else if (name == "begin") {
        if (k.count("begin [draw|bezier|bspline]", 0, 1) && args.size() == 1 &&
            !among((args[0]).c_str(), "draw", "bezier", "bspline", NULL))
            k.wrong(String("begin: '") + args[0] + "' is not draw, bezier or bspline");
    } else if (name == "end") {
        k.count("end takes nothing", 0);
    } else if (name == "bezier" || name == "bezier2" || name == "bspline") {
        if (k.count("<points a span>", 1)) k.numbers(0);
    } else if (name == "extrude") {
        if (k.count("extrude <x> <y> <z> | extrude <face> <x> <y> <z>", 3, 4)) k.numbers(0);
    } else if (name == "revolve") {
        if (k.count("revolve <degrees> <x> <y> <z>", 4)) k.numbers(0);
    } else if (name == "sweep") {
        if (k.between("sweep <cross> [hallway] [onpath]", 1, 3)) {
            k.object(0);
            for (unsigned int i = 1; i < args.size(); i++)
                if (!among((args[i]).c_str(), "hallway", "onpath", "onPath", NULL))
                    k.wrong(String("sweep: '") + args[i] + "' is not hallway or onpath");
        }
    } else if (name == "copy" || name == "cp") {
        if (k.between("copy <thing> [<curve> [align] [geo] [keep] [points]]", 1, 6)) {
            k.object(0);
            if (args.size() >= 2) k.object(1);
            for (unsigned int i = 2; i < args.size(); i++)
                if (!among((args[i]).c_str(), "align", "geo", "keep", "points", NULL))
                    k.wrong(String("copy: '") + args[i] + "' is not align, geo, keep or points");
        }
    } else if (name == "children") {
        if (k.count("children lookat <name> [<start> <end>]", 2, 4)) {
            if (args[0] != "lookat") k.wrong(String("children: only lookat"));
            k.object(1);
            k.numbers(2);
        }
    } else if (name == "lookat") {
        if (k.count("lookat <object> <target> [<start> <end>]", 2, 4)) {
            k.object(0);
            k.object(1);
            k.numbers(2);
        }
    } else if (name == "path") {
        if (k.count("path <target> <curve> [<dx> <dy> <dz> [<freq> [<shift> [<start> <end>]]]]", 2, 5, 6, 7, 9)) {
            k.object(0);
            k.object(1);
            k.numbers(2);
        }
    } else if (name == "register" || name == "reg") {
        if (k.between("register <object> <param> <channel> [<freq> <scale> <offset> <shift> <start> <end>]", 3, 9)) {
            k.object(0);
            k.param(1);
            Generic *c = k.object(2);
            if (c && !isChannel(c)) k.wrong(String("register: '") + args[2] + "' is not a channel");
            k.numbers(3);
        }
    } else if (name == "ref" || name == "reference") {
        if (k.between("ref <object> <param> <target> <param> [<freq> <scale> <offset> <shift> <start> <end>]", 4,
                      10)) {
            k.object(0);
            k.param(1);
            k.object(2);
            k.param(3);
            k.numbers(4);
        }
    } else if (name == "light" || name == "l") {
        k.current("a light", isLight(sel));
        if (k.between("light <param> <value>", 1, 4)) {
            const String &what = args[0];
            if (among((what).c_str(), "on", "off", "point", "dir", NULL)) k.count("light on|off|point|dir", 1);
            else if (what == "spot") { if (k.count("light spot [<x> <y> <z>]", 1, 4)) k.numbers(1); }
            else if (what == "area") { if (k.count("light area <w> <h>", 3)) k.numbers(1); }
            else if (what == "atten") { if (k.count("light atten <c> [<l> <q>]", 2, 4)) k.numbers(1); }
            else if (among((what).c_str(), "ltype", "cutoff", "toggle", "constant", "linear", "quadratic", NULL)) {
                if (k.count("light <param> <value>", 2)) k.numbers(1);
            } else k.wrong(String("light: '") + what + "' is not a light setting");
        }
    } else if (name == "camera" || name == "cam") {
        if (args.size() == 10) k.numbers(0);
        else if (k.between("camera lookat <x> <y> <z> | camera top|front|back|left|right|distance", 1, 4)) {
            if (args[0] == "lookat") {
                if (k.count("camera lookat <x> <y> <z>", 4)) k.numbers(1);
                k.current("a camera (s Cam0)", isCamera(sel));
            } else if (!among((args[0]).c_str(), "top", "r", "right", "l", "left", "back", "b", "front", "f",
                                                        "distance", NULL))
                k.wrong(String("camera: '") + args[0] + "' is not a camera command");
        }
    } else if (name == "fovy" || name == "znear" || name == "zfar" || name == "zNear" || name == "zFar") {
        if (k.count("<amount>", 1)) k.numbers(0);
    } else if (name == "view") {
        if (k.count("view model|channel | view cam <name> | view bgcolor <r> <g> <b>", 1, 2, 4)) {
            if (args.size() == 1 && !among((args[0]).c_str(), "model", "channel", "pnormals", "pnums",
                                                                     "fnormals", "normals", "fnums", "nums", NULL))
                k.wrong(String("view: '") + args[0] + "' is not a view");
            if (args.size() == 2) {
                if (args[0] != "cam" && args[0] != "camera") k.wrong(String("view: only cam takes a name"));
                else { Generic *c = k.object(1); if (c && !isCamera(c)) k.wrong(String("view cam: not a camera")); }
            }
            if (args.size() == 4) {
                if (!among((args[0]).c_str(), "bgcolor", "textcolor", "gridcolor", NULL))
                    k.wrong(String("view: '") + args[0] + "' is not bgcolor, textcolor or gridcolor");
                k.numbers(1);
            }
        }
    } else if (name == "display" || name == "disp") {
        if (k.count("display none|default|... | display gridsize|gridstep <n>", 1, 2)) {
            if (args.size() == 1 && !among((args[0]).c_str(), "none", "default", "wireframe", "axis", "ortho",
                                                                     "texture", "lights", "displaylists", "select",
                                                                     NULL))
                k.wrong(String("display: '") + args[0] + "' is not a display setting");
            if (args.size() == 2) {
                if (args[0] != "gridsize" && args[0] != "gridstep") k.wrong(String("display: gridsize or gridstep"));
                k.numbers(1);
            }
        }
    } else if (name == "timeline" || name == "time") {
        if (k.count("timeline play|stop | timeline set <frame>", 1, 2)) {
            if (args.size() == 1 && args[0] != "play" && args[0] != "stop") k.wrong(String("timeline: play or stop"));
            if (args.size() == 2) {
                if (args[0] != "set") k.wrong(String("timeline: only set takes a frame"));
                k.numbers(1);
            }
        }
    } else if (name == "record") {
        if (k.count("record <dir> <frames> [<width> <height> [png]]", 2, 4, 5)) {
            k.numbers(1, 4);
            if (args.size() == 5 && args[4] != "png") k.wrong(String("record: the fifth word is png"));
            if (!exists(args[0])) k.wrong(String("record: no folder '") + args[0] + "': make it first");
        }
    } else if (name == "export") {
        if (k.count("export <file.json> [<frames>] [quit]", 1, 2, 3)) {
            if (args.size() >= 2) k.numbers(1, 2);
            if (args.size() == 3 && args[2] != "quit") k.wrong(String("export: the third word is quit"));
        }
    } else if (name == "at") {
        if (args.size() < 2) k.wrong(String("at <frame> <command ...>"));
        else {
            char *end = NULL;
            long frame = strtol(args[0].c_str(), &end, 10);
            if (!end || *end || frame < 0) k.wrong(String("at: '") + args[0] + "' is not a frame (0 or more)");
            /* the command itself, as it is now; the names it uses must already exist */
            vector<String> rest(args.begin() + 2, args.end());
            if (args[1] == "at" || args[1] == "strict" || args[1] == "record" || args[1] == "export")
                k.wrong(String("at: ") + args[1] + " cannot run at a frame");
            else {
                later = true;
                if (!command(args[1], rest)) k.fine = false;
                later = false;
            }
        }
    } else if (name == "quit" || name == "q" || name == "strict") {
        k.count("takes nothing", 0);
    } else if (name.size() > 0 && name[0] == '#') {
        /* a comment */
    } else if (!oneOf(name, OTHER)) {
        report(String("'") + name + "' is not a command");
        return false;
    }
    return k.fine;
}

}  // namespace Check
