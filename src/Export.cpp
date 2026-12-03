/* export <file.json> [<frames>] [quit]
 *
 * The scene as it is drawn, written as JSON for another program to read:
 * every object that is drawn, with its polygons as triangles in its own
 * space and its matrix (relative to its parent) at each frame; every light,
 * with its colour at each frame; and the camera at each frame. Frames are
 * stepped exactly as `record` steps them, from time 0, so frame N here is
 * frame N there.
 *
 * Matrices are 16 numbers, column by column, as OpenGL takes them.
 */
#include <stdio.h>
#include <math.h>
#include "Scene.h"
#include "Geo.h"
#include "Poly.h"
#include "Light.h"
#include "Camera.h"

namespace {

struct Node {
    Object * object;
    int parent;
    int mesh;
};

void collect(Object * o, int parent, vector<Node> &nodes) {
    if (isCamera(o)) return;
    if (isGeo(o) && !G(o)->disp) return; /* a template: never drawn */
    Node n = {o, parent, -1};
    nodes.push_back(n);
    int me = nodes.size() - 1;
    for (unsigned int i = 0; i < o->objs.size(); i++) collect(o->objs[i], me, nodes);
}

void text(FILE * fd, const String &s) {
    fputc('"', fd);
    for (unsigned int i = 0; i < s.size(); i++) {
        char c = s[i];
        if (c == '"' || c == '\\') { fputc('\\', fd); fputc(c, fd); }
        else if ((unsigned char) c < 0x20) fprintf(fd, "\\u%04x", c);
        else fputc(c, fd);
    }
    fputc('"', fd);
}

void numbers(FILE * fd, const float * v, int n) {
    fputc('[', fd);
    for (int i = 0; i < n; i++) fprintf(fd, "%s%.6g", i ? "," : "", v[i]);
    fputc(']', fd);
}

void point(FILE * fd, const Point &p) { float v[3] = {p.x, p.y, p.z}; numbers(fd, v, 3); }

/* One part of a mesh: the faces drawn with one material, as triangles. */
void part(FILE * fd, Poly * p, Geo * g, Material * mat, unsigned int begin, unsigned int end, bool &first) {
    vector<float> positions, normals;
    for (unsigned int f = begin; f <= end && f < p->faces.size(); f++) {
        Face &face = p->faces[f];
        unsigned int n = face.vi.size();
        if (n < 3) continue;
        bool bad = false;
        for (unsigned int k = 0; k < n; k++)
            if (face.vi[k] < 1 || (unsigned int) face.vi[k] > p->vertices.size()) bad = true;
        if (bad) continue;
        /* the face's own normal, for corners that have none */
        Point a = p->vertices[face.vi[0]-1], b = p->vertices[face.vi[1]-1], c = p->vertices[face.vi[2]-1];
        Point u(b.x-a.x, b.y-a.y, b.z-a.z), v(c.x-a.x, c.y-a.y, c.z-a.z);
        Point fn(u.y*v.z-u.z*v.y, u.z*v.x-u.x*v.z, u.x*v.y-u.y*v.x);
        float len = sqrt(fn.x*fn.x + fn.y*fn.y + fn.z*fn.z);
        if (len > 0) { fn.x /= len; fn.y /= len; fn.z /= len; }
        for (unsigned int k = 1; k + 1 < n; k++) {
            unsigned int corner[3] = {0, k, k+1};
            for (int j = 0; j < 3; j++) {
                unsigned int at = corner[j];
                Point q = p->vertices[face.vi[at]-1];
                positions.push_back(q.x); positions.push_back(q.y); positions.push_back(q.z);
                Point m = fn;
                if (face.ni.size() > at && face.ni[at] >= 1 && (unsigned int) face.ni[at] <= p->normals.size())
                    m = p->normals[face.ni[at]-1];
                normals.push_back(m.x); normals.push_back(m.y); normals.push_back(m.z);
            }
        }
    }
    if (positions.empty()) return;
    fprintf(fd, "%s{\"diffuse\":", first ? "" : ",");
    first = false;
    numbers(fd, mat ? mat->diffuse : g->diffuse, 4);
    fprintf(fd, ",\"specular\":");
    numbers(fd, mat ? mat->specular : g->specular, 4);
    fprintf(fd, ",\"emission\":");
    numbers(fd, mat ? mat->emission : g->emission, 4);
    fprintf(fd, ",\"shininess\":%.6g,\"positions\":", mat ? mat->shininess : g->shininess[0]);
    numbers(fd, &positions[0], positions.size());
    fprintf(fd, ",\"normals\":");
    numbers(fd, &normals[0], normals.size());
    fputc('}', fd);
}

void mesh(FILE * fd, Geo * g) {
    Poly * p = g->p;
    bool first = true;
    fprintf(fd, "[");
    if (p->groups.empty()) {
        part(fd, p, g, NULL, 0, p->faces.size() - 1, first);
    } else {
        /* faces before, between and after the groups are drawn in the object's own material */
        unsigned int next = 0;
        for (unsigned int i = 0; i < p->groups.size(); i++) {
            PolyGroup &grp = p->groups[i];
            if (grp.begin > next) part(fd, p, g, NULL, next, grp.begin - 1, first);
            part(fd, p, g, grp.mat, grp.begin, grp.end, first);
            next = grp.end + 1;
        }
        if (next < p->faces.size()) part(fd, p, g, NULL, next, p->faces.size() - 1, first);
    }
    fprintf(fd, "]");
}

}

bool Scene::exportScene(String filename, unsigned long int frames) {
    FILE * fd = fopen(filename.c_str(), "w");
    if (!fd) return false;
    vector<Node> nodes;
    for (unsigned int i = 0; i < allOBJS.size(); i++)
        if (isObject(allOBJS[i]) && !O(allOBJS[i])->parent) collect(O(allOBJS[i]), -1, nodes);

    fprintf(fd, "{\"vim3d\":1,\"frames\":%lu,\"background\":", frames);
    numbers(fd, bgcolor, 4);
    fprintf(fd, ",\"nodes\":[");
    for (unsigned int i = 0; i < nodes.size(); i++) {
        Object * o = nodes[i].object;
        fprintf(fd, "%s{\"name\":", i ? "," : "");
        text(fd, o->name);
        fprintf(fd, ",\"parent\":%d", nodes[i].parent);
        if (isLight(o)) {
            Light * l = L(o);
            const char * kind = l->ltype == L_SPOT ? "spot" : (l->ltype == L_DIR ? "directional" : "point");
            fprintf(fd, ",\"light\":{\"type\":\"%s\",\"cutoff\":%.6g,\"direction\":", kind, l->cutoff);
            numbers(fd, l->spotDir, 3);
            fprintf(fd, ",\"ambient\":");
            numbers(fd, l->ambient, 4);
            fprintf(fd, "}");
        } else if (isGeo(o) && G(o)->p && G(o)->p->faces.size() > 0) {
            fprintf(fd, ",\"mesh\":");
            mesh(fd, G(o));
        }
        fprintf(fd, "}");
    }
    fprintf(fd, "],\"camera\":{\"name\":");
    text(fd, camera ? camera->name : String("camera"));
    fprintf(fd, ",\"znear\":%.6g,\"zfar\":%.6g}", camera ? camera->zNear : 0.1, camera ? camera->zFar : 500.0);

    /* each frame, stepped as record steps it */
    fprintf(fd, ",\"samples\":[");
    unsigned long int was = time;
    time = 0;
    runAt(time);
    animCallbackFunc();
    refCallbackFunc();
    for (unsigned long int f = 0; f < frames; f++) {
        fprintf(fd, "%s{\"matrices\":[", f ? "," : "");
        for (unsigned int i = 0; i < nodes.size(); i++) {
            if (i) fputc(',', fd);
            numbers(fd, nodes[i].object->M.mat_array, 16);
        }
        fprintf(fd, "],\"colors\":[");
        for (unsigned int i = 0; i < nodes.size(); i++) {
            if (i) fputc(',', fd);
            Object * o = nodes[i].object;
            if (isLight(o)) numbers(fd, L(o)->diffuse, 4);
            else if (isGeo(o)) numbers(fd, G(o)->diffuse, 4);
            else fprintf(fd, "null");
        }
        fprintf(fd, "]");
        if (camera) {
            fprintf(fd, ",\"eye\":"); point(fd, camera->eye);
            fprintf(fd, ",\"focus\":"); point(fd, camera->focus);
            fprintf(fd, ",\"up\":"); point(fd, camera->up);
            fprintf(fd, ",\"fovy\":%.6g", camera->fovy);
        }
        fprintf(fd, "}");
        time++;
        runAt(time);
        animCallbackFunc();
        refCallbackFunc();
    }
    fprintf(fd, "]}\n");
    fclose(fd);
    time = was;
    return true;
}
