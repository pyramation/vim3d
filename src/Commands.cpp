#include <ctype.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include "Commands.h"
#include "OpTypes.h"
#include "Operations.h"
#include "Scene.h"



namespace Commands {

const Command TABLE[] = {
    {"save", "", "TEXT*", "", Operations::save, OP_SAVE, false, false, true, ""},
    {"quit", "q", "", "", Operations::quit, OP_QUIT, false, true, true, "closes the window, and vim3d with it"},
    {"file", "open o", "PATH", "", Operations::readOBJ, OP_READOBJ, false, true, false, "reads geometry from an OBJ file"},
    {"write", "", "TEXT*", "", Operations::write, OP_WRITE, false, false, true, ""},
    {"znear", "zNear", "FLOAT", "", Operations::zNear, OP_ZNEAR, true, true, false, "the nearest the camera sees"},
    {"zfar", "zFar", "FLOAT", "", Operations::zFar, OP_ZFAR, true, true, false, "the farthest the camera sees"},
    {"fovy", "", "FLOAT", "", Operations::fovy, OP_FOVY, true, true, false, "how tall the view is, in degrees"},
    {"texture", "", "PATH", "", Operations::texture, OP_TEXTURE, true, true, false, "lays a picture on the current geometry: PNG, JPG, HDR, PSD, ...; WebP, TIFF, HEIC and more by ffmpeg or sips"},
    {"draw", "", "TEXT*", "", Operations::draw, OP_DRAW, false, false, false, ""},
    {"bezier2", "", "INT", "geo", Operations::Bezier2, OP_BEZIER2, true, true, false, "smooths the current curve by halving, N times"},
    {"bezier", "", "INT", "geo", Operations::Bezier, OP_BEZIER, true, true, false, "smooths the current curve, N points a span"},
    {"bspline", "", "INT", "geo", Operations::Bspline, OP_BSPLINE, true, true, false, "smooths the current curve as a B-spline, N points a span"},
    {"extrude", "", "FLOAT FLOAT FLOAT | INT FLOAT FLOAT FLOAT", "geo", Operations::Extrude, OP_EXTRUDE, true, true, false, "pulls the curve into a surface along (x, y, z), or one face out"},
    {"revolve", "", "FLOAT FLOAT FLOAT FLOAT", "geo", Operations::Revolve, OP_REVOLVE, true, true, false, "turns the curve into a surface of revolution"},
    {"compute", "", "[smooth]", "geo", Operations::compute, OP_COMPUTE, true, true, false, "works out its normals: one to a face, or blended (smooth)"},
    {"bounds", "", "TEXT*", "", Operations::bounds, OP_BOUNDS, false, false, false, ""},
    {"diffuse", "", "FLOAT FLOAT FLOAT FLOAT", "geo|light", Operations::diffuse, OP_DIFFUSE, true, true, false, "its colour under light (r g b a, 0 to 1)"},
    {"specular", "", "FLOAT FLOAT FLOAT FLOAT", "geo|light", Operations::specular, OP_SPECULAR, true, true, false, "the colour of its highlight"},
    {"ambient", "", "FLOAT FLOAT FLOAT FLOAT", "geo|light", Operations::ambient, OP_AMBIENT, true, true, false, "its colour in shadow"},
    {"shininess", "", "FLOAT", "geo", Operations::shininess, OP_SHININESS, true, true, false, "how tight the highlight is, 0 to 128"},
    {"rotate", "", "FLOAT FLOAT FLOAT FLOAT", "geo|light", Operations::rotate, OP_ROTATE, true, true, false, "turns the current object DEG degrees about the axis (x, y, z)"},
    {"m", "translate mv", "FLOAT FLOAT FLOAT", "object", Operations::translate, OP_TRANSLATE, true, true, false, "moves the current object by (x, y, z); a camera's eye and focus together"},
    {"scale", "", "FLOAT FLOAT FLOAT", "geo", Operations::scale, OP_SCALE, true, true, false, "stretches the current object along its own axes"},
    {"add", "", "(light|cam|camera|geo|cube) | grid [FLOAT [FLOAT [FLOAT [FLOAT [FLOAT]]]]] | sphere [FLOAT [FLOAT [INT]]] | (ellipse|ellipseFace|circle|circleFace|ring|channel) FLOAT*", "", Operations::add, OP_ADD, false, true, false, "makes a new object, which becomes current"},
    {"load", "", "PATH | channel PATH", "", Operations::load, OP_LOAD, false, true, false, "runs another scene here, or reads a channel"},
    {"delete", "", "TEXT*", "", Operations::Delete, OP_DELETE, false, false, false, ""},
    {"Vexplore", "", "TEXT*", "", Operations::Vexplore, OP_VEXPLORE, false, false, false, ""},
    {"Sexplore", "", "TEXT*", "", Operations::Sexplore, OP_SEXPLORE, false, false, false, ""},
    {"matrix", "", "FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT", "object", Operations::Matrix, OP_MATRIX, true, true, false, "sets the current object's whole matrix, column by column"},
    {"position", "", "FLOAT FLOAT FLOAT", "object", Operations::Position, OP_POSITION, true, true, false, "puts the current object at (x, y, z); a camera's eye"},
    {"up", "", "FLOAT FLOAT FLOAT", "camera", Operations::Up, OP_UP, true, true, false, "which way is up for the current camera"},
    {"lookat", "", "NAME NAME [INT INT]", "", Operations::Lookat, OP_LOOKAT, true, true, false, "the first turns to face the second, every frame"},
    {"name", "", "NEWNAME", "any", Operations::Name, OP_NAME, false, true, false, "names the current object"},
    {"clear", "", "TEXT*", "", Operations::Clear, OP_CLEAR, false, false, false, ""},
    {"pinfo", "", "TEXT*", "", Operations::Properties, OP_PROPERTIES, false, false, false, ""},
    {"minfo", "", "TEXT*", "", Operations::MatrixInfo, OP_MATRIX_INFO, false, false, false, ""},
    {"ls", "list", "TEXT*", "", Operations::List, OP_LIST, false, false, false, ""},
    {"view", "", "(model|channel|pnormals|pnums|fnormals|normals|fnums|nums) | (cam|camera) CAMERA | (bgcolor|textcolor|gridcolor) FLOAT FLOAT FLOAT", "", Operations::View, OP_VIEW, false, true, false, "what the window shows: the background colour, the camera looked through"},
    {"channel", "chan c", "TEXT*", "", Operations::ChannelOp, OP_CHANNEL, true, false, false, ""},
    {"history", "hinfo", "TEXT*", "", Operations::History, OP_HISTORY, false, false, false, ""},
    {"light", "l", "(on|off|point|dir) | spot [FLOAT FLOAT FLOAT] | (ltype|cutoff|toggle|constant|linear|quadratic) FLOAT | area FLOAT FLOAT | atten FLOAT [FLOAT FLOAT]", "light", Operations::LightOp, OP_LIGHT, true, true, false, "sets the current light's kind, cone and fading"},
    {"geo", "", "TEXT*", "", Operations::GeoOp, OP_GEO, true, false, false, ""},
    {"copy", "cp", "NAME | NAME NAME (align|geo|keep|points)*", "", Operations::Copy, OP_COPY, false, true, false, "a new object sharing the first's geometry; with a second, a copy at each of its points, as children of a new object"},
    {"h", "help", "TEXT*", "", Operations::Help, OP_HELP, false, false, false, ""},
    {"s", "select", "NAME", "", Operations::Select, OP_SELECT, false, true, false, "makes the object called NAME current"},
    {"camera", "cam", "{camera} lookat FLOAT FLOAT FLOAT | (top|r|right|l|left|back|b|front|f|distance) | FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT FLOAT", "", Operations::CameraOp, OP_CAMERA, false, true, false, "points the current camera (lookat), or sets the view"},
    {"object", "obj", "TEXT*", "", Operations::ObjectOp, OP_OBJECT, false, false, false, ""},
    {"begin", "", "[(draw|bezier|bspline)]", "", Operations::BeginOp, OP_BEGIN, false, true, false, "starts a curve: one point a line until end"},
    {"end", "", "", "", Operations::EndOp, OP_END, false, true, false, "ends a curve"},
    {"register", "reg", "NAME PARAM CHANNEL [FLOAT [FLOAT [FLOAT [INT [INT INT]]]]]", "", Operations::Register, OP_REGISTER, false, true, false, "drives one of an object's values with a channel, every frame"},
    {"ref", "reference", "NAME PARAM NAME PARAM [FLOAT [FLOAT [FLOAT [INT [INT INT]]]]]", "", Operations::Reference, OP_REFERENCE, false, true, false, "makes one object's value follow another's, every frame"},
    {"sweep", "", "NAME [(hallway|onpath|onPath) [(hallway|onpath|onPath)]]", "geo", Operations::Sweep, OP_SWEEP, true, true, false, "sweeps the curve NAME along the current one"},
    {"path", "", "NAME NAME [FLOAT FLOAT FLOAT [INT [INT [INT INT]]]]", "", Operations::Path, OP_PATH, false, true, false, "moves the first along the points of the second, one a frame"},
    {"poly", "", "TEXT*", "", Operations::PolyOp, OP_POLY, true, false, false, ""},
    {"render", "", "TEXT*", "", Operations::Render, OP_RENDER, false, false, true, ""},
    {"record", "", "DIR INT [INT INT [png]]", "", Operations::Record, -1, false, true, true, "plays from frame 0 and writes each frame to DIR, then quits"},
    {"strict", "", "", "", Operations::Strict, -1, false, true, false, "checks every line from here on before it runs"},
    {"at", "", "INT TEXT", "", Operations::At, -1, false, true, false, "runs the command when the frame clock reaches the frame"},
    {"export", "", "OUT [INT [quit]]", "", Operations::Export, -1, false, true, true, "writes the scene as drawn, frame by frame, as JSON"},
    {"timeline", "time", "(play|stop) | set INT", "", Operations::Timeline, OP_TIMELINE, false, true, false, "plays or stops time, or sets the frame"},
    {"display", "disp", "(none|default|wireframe|axis|ortho|texture|lights|displaylists|select) | (gridsize|gridstep) INT", "", Operations::Display, OP_DISPLAY, false, true, false, "what is drawn: none is the scene alone"},
    {"clearall", "", "TEXT*", "", Operations::clearall, OP_CLEARALL, false, false, false, ""},
    {"children", "", "lookat NAME [INT INT]", "object", Operations::Children, OP_CHILDREN, true, true, false, "each child of the current object turns to face NAME, every frame"},
    {"tree", "", "TEXT*", "", Operations::tree, -1, false, false, false, ""},
    {"raytrace", "", "TEXT*", "", Operations::RayTrace, OP_RAYTRACE, false, false, true, ""},
    {"convert", "", "TEXT*", "", Operations::Convert, OP_CONVERT, false, false, false, ""},
    {"eval", "", "TEXT*", "", Operations::Eval, OP_EVAL, false, false, false, ""},
    {"reflection", "refl", "FLOAT FLOAT FLOAT", "geo", Operations::reflection, OP_REFLECTION, true, true, false, "how much it reflects (for the ray tracer)"},
    {"testing", "", "TEXT*", "", Operations::testing, OP_TESTING, false, false, false, ""},
    {"emission", "", "FLOAT FLOAT FLOAT FLOAT", "geo|light", Operations::emission, OP_EMISSION, true, true, false, "light it gives off itself"},
    {"refraction", "", "FLOAT", "geo", Operations::refraction, OP_REFRACTION, true, true, false, "its refractive index (for the ray tracer)"},
    {"normalmap", "", "TEXT*", "", Operations::normalMap, OP_NORMALMAP, true, false, false, ""},
    {"invertNormals", "", "TEXT*", "", Operations::invertNormals, OP_INVERTNORMALS, true, false, false, ""},
    {"cloth", "", "TEXT*", "", Operations::cloth, OP_CLOTH, true, false, false, ""},
    {"server", "", "TEXT*", "", Operations::server, OP_CONNECT, false, false, true, ""},
    {"connect", "", "TEXT*", "", Operations::connect, -1, false, false, true, ""},
    {"send", "", "TEXT*", "", Operations::send, OP_SEND, false, false, true, ""},
};
const int COUNT = sizeof(TABLE) / sizeof(TABLE[0]);

namespace {

/* the words of a string, split on spaces */
vector<String> split(const String &s) {
    vector<String> out;
    String word;
    for (unsigned int i = 0; i <= s.size(); i++) {
        if (i == s.size() || s[i] == ' ') {
            if (!word.empty()) out.push_back(word);
            word.clear();
        } else word += s[i];
    }
    return out;
}

/* One part of a signature. */
struct Item {
    enum Kind { WORD, CHOICE, TYPE, OPTIONAL } kind;
    String text;
    vector<String> choices;
    bool star;
    vector<Item> group;
};

bool isType(const String &w) {
    static const char *types[] = {"NAME", "CHANNEL", "CAMERA", "NEWNAME", "PARAM", "FLOAT", "INT", "PATH", "DIR",
                                  "OUT", "WORD", "TEXT", NULL};
    for (int i = 0; types[i]; i++) if (w == types[i]) return true;
    return false;
}

/* a form, as items; `at` moves past what was read */
vector<Item> parse(const String &form, unsigned int &at) {
    vector<Item> items;
    while (at < form.size()) {
        char c = form[at];
        if (c == ' ') { at++; continue; }
        if (c == ']') { at++; break; }
        Item item;
        item.star = false;
        if (c == '[') {
            at++;
            item.kind = Item::OPTIONAL;
            item.group = parse(form, at);
        } else if (c == '(') {
            unsigned int close = form.find(')', at);
            item.kind = Item::CHOICE;
            String inside = form.substr(at + 1, close - at - 1);
            String one;
            for (unsigned int i = 0; i <= inside.size(); i++) {
                if (i == inside.size() || inside[i] == '|') { item.choices.push_back(one); one.clear(); }
                else one += inside[i];
            }
            at = close + 1;
        } else {
            String word;
            while (at < form.size() && form[at] != ' ' && form[at] != ']' && form[at] != '*') word += form[at++];
            item.kind = isType(word) ? Item::TYPE : Item::WORD;
            item.text = word;
        }
        if (at < form.size() && form[at] == '*') { item.star = true; at++; }
        items.push_back(item);
    }
    return items;
}

/* forms of a signature, split on " | " outside brackets and parentheses */
vector<String> forms(const String &signature) {
    vector<String> out;
    int depth = 0;
    String one;
    for (unsigned int i = 0; i < signature.size(); i++) {
        char c = signature[i];
        if (c == '(' || c == '[') depth++;
        if (c == ')' || c == ']') depth--;
        if (depth == 0 && c == '|' && i > 0 && signature[i - 1] == ' ') {
            while (!one.empty() && one[one.size() - 1] == ' ') one.erase(one.size() - 1);
            out.push_back(one);
            one.clear();
            while (i + 1 < signature.size() && signature[i + 1] == ' ') i++;
            continue;
        }
        one += c;
    }
    out.push_back(one);
    return out;
}

bool number(const String &s, bool whole) {
    if (s.empty()) return false;
    char *end = NULL;
    if (whole) strtol(s.c_str(), &end, 10);
    else strtod(s.c_str(), &end);
    return end && *end == '\0';
}

const char *PARAMS[] = {"tx", "ty", "tz", "rx", "ry", "rz", "diffr", "diffg", "diffb", "diffa", "specr", "specg",
                        "specb", "speca", "ambr", "ambg", "ambb", "amba", "shine", "lookat", "pos", "update", NULL};

/* why `word` is not a `type`, or "" when it is */
String wrongWord(const String &type, const String &word) {
    struct stat held;
    if (type == "FLOAT") return number(word, false) ? "" : "'" + word + "' is not a number";
    if (type == "INT") return number(word, true) ? "" : "'" + word + "' is not a whole number";
    if (type == "NAME" || type == "CHANNEL" || type == "CAMERA") {
        Generic *o = Scene::getObjectByName(Scene::allObjects, word);
        if (!o) return "nothing is named '" + word + "'";
        if (type == "CHANNEL" && !Generic::isChannel(o)) return "'" + word + "' is not a channel";
        if (type == "CAMERA" && !Generic::isCamera(o)) return "'" + word + "' is not a camera";
        return "";
    }
    if (type == "NEWNAME") {
        if (Scene::nameExists(Scene::allObjects, word) && !(Scene::selected && Scene::selected->name == word))
            return "'" + word + "' is taken";
        return "";
    }
    if (type == "PARAM") {
        for (int i = 0; PARAMS[i]; i++) if (word == PARAMS[i]) return "";
        return "'" + word + "' is not a value that can move (tx, ty, tz, rx, ry, rz, diffr ... amba, shine)";
    }
    if (type == "PATH") {
        if (stat(word.c_str(), &held) == 0) return "";
        return "no file '" + word + "' (read from the folder vim3d started in)";
    }
    if (type == "DIR") {
        if (stat(word.c_str(), &held) == 0 && S_ISDIR(held.st_mode)) return "";
        return "no folder '" + word + "': make it first";
    }
    return "";
}

/* how far a failed match got, and why */
struct Failure {
    int at;
    String why;
};

void failed(Failure &best, int at, const String &why) {
    if (at > best.at) { best.at = at; best.why = why; }
}

bool one(const Item &item, const vector<String> &args, unsigned int a, Failure &best, bool shapeOnly) {
    if (a >= args.size()) {
        failed(best, a, "missing " + (item.kind == Item::TYPE ? item.text : item.kind == Item::WORD ? "'" + item.text + "'" : String("a word")));
        return false;
    }
    const String &w = args[a];
    if (item.kind == Item::WORD) {
        if (w == item.text) return true;
        failed(best, a, "'" + w + "' is not '" + item.text + "'");
        return false;
    }
    if (item.kind == Item::CHOICE) {
        String list;
        for (unsigned int c = 0; c < item.choices.size(); c++) {
            if (w == item.choices[c]) return true;
            list += (c ? ", " : "") + item.choices[c];
        }
        failed(best, a, "'" + w + "' is not one of " + list);
        return false;
    }
    if (shapeOnly) return true;
    String why = wrongWord(item.text, w);
    if (why.size()) { failed(best, a, why); return false; }
    return true;
}

bool matches(const vector<Item> &items, unsigned int i, const vector<String> &args, unsigned int a, Failure &best,
             vector<String> *kinds = NULL) {
    if (i == items.size()) {
        if (a == args.size()) return true;
        failed(best, a, "'" + args[a] + "' is one word too many");
        return false;
    }
    const Item &item = items[i];
    if (item.kind == Item::OPTIONAL) {
        vector<Item> rest(item.group);
        rest.insert(rest.end(), items.begin() + i + 1, items.end());
        return matches(rest, 0, args, a, best, kinds) || matches(items, i + 1, args, a, best, kinds);
    }
    if (item.kind == Item::TYPE && item.text == "TEXT") {
        if (!item.star && a >= args.size()) { failed(best, a, "missing the rest of the line"); return false; }
        return true;
    }
    if (item.star) {
        for (unsigned int k = a;; k++) {
            if (matches(items, i + 1, args, k, best, kinds)) {
                if (kinds && item.kind == Item::TYPE)
                    for (unsigned int at = a; at < k; at++) (*kinds)[at] = item.text;
                return true;
            }
            if (!one(item, args, k, best, kinds != NULL)) return false;
        }
    }
    if (!one(item, args, a, best, kinds != NULL) || !matches(items, i + 1, args, a + 1, best, kinds)) return false;
    if (kinds && item.kind == Item::TYPE) (*kinds)[a] = item.text;
    return true;
}

/* what must be current, as words */
String needed(const String &needs) {
    String out;
    vector<String> kinds;
    String one;
    for (unsigned int i = 0; i <= needs.size(); i++) {
        if (i == needs.size() || needs[i] == '|') { kinds.push_back(one); one.clear(); }
        else one += needs[i];
    }
    for (unsigned int k = 0; k < kinds.size(); k++) {
        String w = kinds[k] == "geo" ? "geometry" : kinds[k] == "light" ? "a light"
                 : kinds[k] == "camera" ? "a camera (s Cam0)" : kinds[k] == "object" ? "an object" : "anything";
        out += (k ? " or " : "") + w;
    }
    return out;
}

bool current(const String &needs) {
    Generic *sel = Scene::selected;
    if (needs.empty()) return true;
    String one;
    for (unsigned int i = 0; i <= needs.size(); i++) {
        if (i == needs.size() || needs[i] == '|') {
            if (one == "any" && sel) return true;
            if (one == "object" && Generic::isObject(sel)) return true;
            if (one == "geo" && Generic::isGeo(sel)) return true;
            if (one == "light" && Generic::isLight(sel)) return true;
            if (one == "camera" && Generic::isCamera(sel)) return true;
            one.clear();
        } else one += needs[i];
    }
    return false;
}

}  // namespace

const Command *find(const String &word) {
    for (int i = 0; i < COUNT; i++) {
        if (word == TABLE[i].name) return &TABLE[i];
        vector<String> also = split(TABLE[i].aliases);
        for (unsigned int k = 0; k < also.size(); k++) if (word == also[k]) return &TABLE[i];
    }
    return NULL;
}

String usage(const Command &command) {
    return String(command.name) + (command.signature[0] ? String(" ") + command.signature : String());
}

String check(const Command &command, const vector<String> &args, bool later) {
    if (!command.core) return "";
    vector<String> all = forms(command.signature);
    Failure best = {-1, ""};
    for (unsigned int f = 0; f < all.size(); f++) {
        String form = all[f];
        String needs = command.needs;
        if (form.compare(0, 8, "{camera}") == 0) {
            needs = "camera";
            form = form.substr(8);
        }
        unsigned int at = 0;
        vector<Item> items = parse(form, at);
        if (!matches(items, 0, args, 0, best)) continue;
        if (!later && !current(needs))
            return String(command.name) + ": the current object is not " + needed(needs);
        if (String(command.name) == "at") {
            const Command *inner = find(args[1]);
            if (!inner) return "at: '" + args[1] + "' is not a command";
            String name = inner->name;
            if (name == "at" || name == "strict" || name == "record" || name == "export")
                return "at: " + name + " cannot run at a frame";
            vector<String> rest(args.begin() + 2, args.end());
            String why = check(*inner, rest, true);
            return why.empty() ? "" : "at " + args[0] + ": " + why;
        }
        return "";
    }
    String why = best.why.empty() ? String("wrong arguments") : best.why;
    if (why.compare(0, 7, "missing") == 0 || why.find("too many") != String::npos)
        why += "; it is written " + usage(command);
    return String(command.name) + ": " + why;
}

vector<String> words(const String &line, vector<bool> *quoted) {
    vector<String> out;
    if (quoted) quoted->clear();
    String::size_type i = 0, n = line.size();
    while (i < n && (line[i] == ' ' || line[i] == '\t' || line[i] == ':')) i++;
    while (i < n) {
        char c = line[i];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') { i++; continue; }
        if (c == '#') break;
        if (quoted) quoted->push_back(c == '"');
        String word;
        if (c == '"') {
            i++;
            while (i < n && line[i] != '"') word += line[i++];
            if (i < n) i++;
            out.push_back(word);
            continue;
        }
        while (i < n && line[i] != ' ' && line[i] != '\t' && line[i] != '\r' && line[i] != '\n') word += line[i++];
        out.push_back(word);
    }
    return out;
}

vector<String> operandKinds(const Command *command, const vector<String> &args) {
    vector<String> kinds(args.size());
    if (!command) return kinds;
    vector<String> all = forms(command->signature);
    Failure best = {-1, ""};
    for (unsigned int f = 0; f < all.size(); f++) {
        const String &form = all[f];
        unsigned int at = form.compare(0, 8, "{camera}") == 0 ? 8 : 0;
        if (matches(parse(form, at), 0, args, 0, best, &kinds)) break;
    }
    return kinds;
}

static bool nameChar(char c) {
    return isalnum((unsigned char) c) || c == '_';
}

String spec2Operand(const String &word, const String &kind) {
    if (kind == "NEWNAME" || kind == "PARAM" || kind == "PATH" || kind == "DIR" || kind == "OUT" || kind == "WORD")
        return String();
    if (word == "/obj" || word == "/ch" || word.compare(0, 5, "/obj/") == 0 || word.compare(0, 4, "/ch/") == 0)
        return String("'") + word + "' (a node path)";
    if (kind == "NAME" || kind == "CHANNEL" || kind == "CAMERA") return String();
    static const char *reads[] = {"ch(", "chf(", "cht(", NULL};
    for (int r = 0; reads[r]; r++) {
        String read(reads[r]);
        for (String::size_type at = word.find(read); at != String::npos; at = word.find(read, at + 1))
            if (at == 0 || !nameChar(word[at - 1])) return read + ") (a channel read)";
    }
    static const char *variables[] = {"$NFRAMES", "$FPS", "$TAU", "$PI", "$F", "$T", "$E", NULL};
    for (int v = 0; variables[v]; v++) {
        String variable(variables[v]);
        for (String::size_type at = word.find(variable); at != String::npos; at = word.find(variable, at + 1)) {
            String::size_type after = at + variable.size();
            if (after == word.size() || !nameChar(word[after])) return variable + " (an expression variable)";
        }
    }
    return String();
}

String quoteWord(const String &word) {
    if (word.find('"') == String::npos &&
        (word.empty() || word[0] == '#' || word.find_first_of(" \t\r\n") != String::npos || !spec2Operand(word).empty()))
        return String("\"") + word + '"';
    return word;
}

void markdown(FILE *out) {
    fprintf(out, "| Command | Also | Takes | Needs current | What it does |\n| --- | --- | --- | --- | --- |\n");
    for (int i = 0; i < COUNT; i++) {
        const Command &c = TABLE[i];
        if (!c.core) continue;
        String takes = c.signature;
        String escaped;
        for (unsigned int k = 0; k < takes.size(); k++) escaped += takes[k] == '|' ? String("\\|") : String(1, takes[k]);
        String also;
        vector<String> names = split(c.aliases);
        for (unsigned int k = 0; k < names.size(); k++) also += (k ? ", `" : "`") + names[k] + "`";
        fprintf(out, "| `%s` | %s | %s | %s | %s |\n", c.name, also.c_str(),
                escaped.empty() ? "" : (String("`") + escaped + "`").c_str(),
                c.needs[0] ? needed(c.needs).c_str() : "", c.summary);
    }
    fprintf(out, "\nKnown but not part of the format (not checked):");
    for (int i = 0; i < COUNT; i++)
        if (!TABLE[i].core) {
            fprintf(out, " `%s`", TABLE[i].name);
            vector<String> names = split(TABLE[i].aliases);
            for (unsigned int k = 0; k < names.size(); k++) fprintf(out, " `%s`", names[k].c_str());
        }
    fprintf(out, ".\n");
}

static String jsonString(const String &text) {
    String out = "\"";
    for (unsigned int k = 0; k < text.size(); k++) {
        char c = text[k];
        if (c == '"' || c == '\\') out += '\\';
        out += c;
    }
    return out + '"';
}

void json(FILE *out) {
    fprintf(out, "[\n");
    bool first = true;
    for (int i = 0; i < COUNT; i++) {
        const Command &c = TABLE[i];
        if (!c.core) continue;
        String aliases;
        vector<String> names = split(c.aliases);
        for (unsigned int k = 0; k < names.size(); k++) aliases += (k ? ", " : "") + jsonString(names[k]);
        fprintf(out, "%s  {\"name\": %s, \"aliases\": [%s], \"signature\": %s, \"needs\": %s, \"edits\": %s, "
                "\"output\": %s, \"summary\": %s}", first ? "" : ",\n", jsonString(c.name).c_str(), aliases.c_str(),
                jsonString(c.signature).c_str(), jsonString(c.needs).c_str(), c.history ? "true" : "false",
                c.output ? "true" : "false", jsonString(c.summary).c_str());
        first = false;
    }
    fprintf(out, "\n]\n");
}

}  // namespace Commands
