#include "Term.h"
#include "Check.h"
#include "Commands.h"
#include <string.h>
#include "Func.h"
#include "Primitives.h"
#include "Scene.h"
#include "Operations.h"

#include <stdlib.h>
#include <algorithm>

#define toks(x) (atof((*(tokens.begin()+x)).c_str()))

// The commands are in Commands.cpp, one table for running, checking, help and the docs.

// VARIABLES

String Term::buffer;
vector<String> Term::lines;
unsigned int Term::hist_index;


// METHODS

void Term::commandLine() {
    Term::buffer.push_back(':');
    ivMODE|=COMMAND_MODE;
}

int modulo(int a, int m) {
    if (m==0) return 0;
    if ((a%m)<0) return a%m+m;
    return a%m;
}

void Term::goBack() {
    if (lines.size() > 0) {
        hist_index = modulo((hist_index-1),lines.size());
        buffer.clear();
        buffer = lines[hist_index];
    }
}

void Term::goForward() {
    if (lines.size() > 0) {
        hist_index = modulo((hist_index+1),lines.size());
        buffer.clear();
        buffer = lines[hist_index];
    }
}

void Term::parse(String& str, bool hist) {

    /* words as Commands::words reads them: spaces and tabs, a leading :, "quotes", # comments */
    vector<String> tokens = Commands::words(str);
    if (tokens.size() > 0) {
        String command = *(tokens.begin());

        // store history
        if (!hist) lines.push_back(str);


        // catch begin clauses (stricly for files)
        if (!command.compare("end")) {
            /* an end with no begin open closes nothing */
            if (Check::on && !(ivMODE & BEGIN_MODE)) Check::report(String("end with no begin, repeat or define open"));
            ivMODE&=~BEGIN_MODE;
            /* only geometry is cooked (a camera or light current here used to crash) */
            if (isGeo(selOBJ)) G(selOBJ)->recook();
        }
        if ((ivMODE & BEGIN_MODE) && Check::on && command.compare("end")) Check::point(tokens);
        if (ivMODE & BEGIN_MODE) {
            if (!Scene::curve) Scene::addCurve();
            if (tokens.size() == 3) {
                Scene::curve->addPoint(Point(toks(0), toks(1), toks(2)));
            } else if (tokens.size() == 2 ) {
                Scene::curve->addPoint(Point(toks(0), 0.0, toks(1)));
            } else if (tokens.size() == 1 ) {
                Scene::curve->addPoint(Point(Scene::curve->points.size(), toks(0), 0.0));
            }
        } else {
            const Command * found = Commands::find(command);

            /* only add history if this isn't a history call */
            if (!hist && isObject(selOBJ)) {
                const char * t = str.c_str();
                while( *t == ':') t++;
                str = String(t);
                if (found && found->history && str.size() > 0) O(selOBJ)->history.push_back(str);
            }

            tokens.erase(tokens.begin());
            if (!command.compare("strict")) Check::on = true;
            if (Check::on) {
                bool fine = Check::command(command, tokens);
                /* checking only: nothing is recorded, exported, saved or quit */
                if (Check::dry && found && found->output) return;
                /* a strict run with problems records, exports and quits nothing */
                if (!Check::dry && found && (!strcmp(found->name, "record") || !strcmp(found->name, "export")))
                    Check::stopIfProblems(found->name);
                if (!fine) return;
            }
            if (found) found->run(tokens);
        }
    }
}

void Term::Tokenize(const String& str,
        vector<String>& tokens,
        const String& delimiters) {
    // Skip delimiters at beginning.
    String::size_type lastPos = str.find_first_not_of(delimiters, 0);
    // Find first "non-delimiter".
    String::size_type pos     = str.find_first_of(delimiters, lastPos);

    while (String::npos != pos || String::npos != lastPos) {
        // Found a token, add it to the vector.
        tokens.push_back(str.substr(lastPos, pos - lastPos));
        // Skip delimiters.  Note the "not_of"
        lastPos = str.find_first_not_of(delimiters, pos);
        // Find next "non-delimiter"
        pos = str.find_first_of(delimiters, lastPos);
    }
}

int Term::match(char *s, char *t) {
    for( ; *s == *t; s++, t++) if (*s == '\0') return 1;
    return 0;
}
int Term::is_lower(char * s) {return ( 'a' <= *s && *s <= 'z');}
int Term::is_upper(char * s) {return ( 'A' <= *s && *s <= 'Z');}
int Term::nocase_match(char *s, char *t) {
    if (is_lower(s) && is_lower(t) && *s == *t) return 1;
    if (is_lower(s) && is_upper(t) && *s == *t + 32) return 1;
    if (is_upper(s) && is_lower(t) && *s + 32 == *t) return 1;
    if (is_upper(s) && is_upper(t) && *s ==*t) return 1;
    return 0;
}
int Term::cmd_match(char *s, char *t) {
    while (*s == ' ') s++;
    while (*t == ' ') t++;
    for ( ; nocase_match(s,t); s++, t++) {
        if ((*s == ' ' || *s == '\0' || *s == '\n') && *t == '\0') return 1;
    }
    if ((*s == ' ' || *s == '\0' || *s == '\n') && *t == '\0') return 1;
    return 0;
}

char * Term::prompt() {
    int i = 0;
    int len = 10; 
    char * s;
    char c;
    s = (char *) malloc(sizeof(char) * len);
    printf(">");
    while((c=getchar()) != '\n') {
        if (c == EOF) break;
        if (i >= (len - 1)) {
            len = len * 2;
            s = (char *) realloc(s, sizeof(char) * len);
        }
        s[i++] = c;
    }
    s[i] = '\0';
    return s;
}

Term::Term() {
    lines = vector<String>();
    buffer = String();
    hist_index=0;
}

Term::~Term() {}
