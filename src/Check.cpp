#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include "Check.h"
#include "Scene.h"
#include "Commands.h"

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
    fprintf(stderr, "%s:%d: ", file.c_str(), line);
    fwrite(message.data(), 1, message.size(), stderr);
    fputc('\n', stderr);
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
    return end == s.c_str() + s.size();
}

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
    /* what each command takes is in its signature, in Commands.cpp: the same table that runs it */
    const Command *found = Commands::find(name);
    if (!found) {
        report(String("'") + name + "' is not a command");
        return false;
    }
    String problem = Commands::check(*found, args, false);
    if (problem.empty()) return true;
    report(problem);
    return false;
}

}  // namespace Check
