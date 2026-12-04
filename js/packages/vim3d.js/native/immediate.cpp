/* glBegin/glEnd, display lists, glPolygonMode and the light and material
 * calls, built on client arrays. The emulation's own immediate mode sizes a
 * primitive by its first vertex, so primitives whose vertices carry different
 * attributes (vim3d's normals and colors) come out as garbage. */
#define VIM3D_COMPAT_IMPL
#include "compat.h"

#include <emscripten.h>

#include <algorithm>
#include <map>
#include <vector>

struct Vertex { GLfloat pos[3], color[4], normal[3], tex[2]; };

static GLfloat curColor[4] = {1, 1, 1, 1};
static GLfloat curNormal[3] = {0, 0, 1};
static GLfloat curTex[2] = {0, 0};
static GLenum polygonMode = GL_FILL;
static GLenum beginMode = 0;
static bool inBegin = false;
static std::vector<Vertex> prim, out, batch;
static GLenum batchMode = 0;
static bool batching = false;

/* display lists: the calls between glNewList and glEndList, replayed */

enum { OP_BEGIN, OP_END, OP_VERTEX, OP_NORMAL, OP_TEXCOORD, OP_COLOR };
struct Op { int op; GLfloat a, b, c, d; };

static std::map<GLuint, std::vector<Op> > lists;
static GLuint nextList = 1;
static std::vector<Op> *recording = NULL;
static bool executeWhileRecording = false;

static bool record(int op, GLfloat a = 0, GLfloat b = 0, GLfloat c = 0, GLfloat d = 0) {
    if (!recording) return true;
    Op o = {op, a, b, c, d};
    recording->push_back(o);
    return executeWhileRecording;
}

static void edge(const Vertex &a, const Vertex &b) { out.push_back(a); out.push_back(b); }

static void tri(const Vertex &a, const Vertex &b, const Vertex &c) {
    if (polygonMode == GL_LINE) { edge(a, b); edge(b, c); edge(c, a); return; }
    out.push_back(a); out.push_back(b); out.push_back(c);
}

/* the outline of a polygon, so a wireframe quad has no diagonal */
static void outline(size_t first, size_t count) {
    for (size_t i = 0; i < count; i++) edge(prim[first + i], prim[first + (i + 1) % count]);
}

static void polygon(size_t first, size_t count) {
    if (polygonMode == GL_LINE) { outline(first, count); return; }
    for (size_t i = 1; i + 1 < count; i++) tri(prim[first], prim[first + i], prim[first + i + 1]);
}

static void draw(GLenum mode, const std::vector<Vertex> &out) {
    if (out.empty()) return;
    const GLsizei stride = sizeof(Vertex);
    glEnableClientState(GL_VERTEX_ARRAY);
    glEnableClientState(GL_COLOR_ARRAY);
    glEnableClientState(GL_NORMAL_ARRAY);
    glEnableClientState(GL_TEXTURE_COORD_ARRAY);
    /* the emulation copies client arrays into temp buffers of at most 2 MB
     * from the pointer on, so big batches draw in chunks; a multiple of 6
     * keeps lines and triangles whole */
    const size_t chunk = (mode == GL_LINE_STRIP || mode == GL_LINE_LOOP) ? out.size()
                         : 6 * ((1 << 20) / sizeof(Vertex) / 6);
    for (size_t first = 0; first < out.size(); first += chunk) {
        const Vertex &v = out[first];
        glVertexPointer(3, GL_FLOAT, stride, v.pos);
        glColorPointer(4, GL_FLOAT, stride, v.color);
        glNormalPointer(GL_FLOAT, stride, v.normal);
        glTexCoordPointer(2, GL_FLOAT, stride, v.tex);
        glDrawArrays(mode, 0, (GLsizei) std::min(chunk, out.size() - first));
    }
    glDisableClientState(GL_TEXTURE_COORD_ARRAY);
    glDisableClientState(GL_NORMAL_ARRAY);
    glDisableClientState(GL_COLOR_ARRAY);
    glDisableClientState(GL_VERTEX_ARRAY);
    glColor4f(curColor[0], curColor[1], curColor[2], curColor[3]);
}

static void flush() {
    out.clear();
    const size_t n = prim.size();
    GLenum mode = GL_TRIANGLES;
    switch (beginMode) {
        case GL_POINTS: case GL_LINES: case GL_LINE_STRIP: case GL_LINE_LOOP:
            out = prim;
            mode = beginMode;
            break;
        case GL_TRIANGLES:
            for (size_t i = 0; i + 2 < n; i += 3) tri(prim[i], prim[i + 1], prim[i + 2]);
            break;
        case GL_TRIANGLE_STRIP:
            for (size_t i = 0; i + 2 < n; i++)
                if (i % 2) tri(prim[i + 1], prim[i], prim[i + 2]);
                else tri(prim[i], prim[i + 1], prim[i + 2]);
            break;
        case GL_TRIANGLE_FAN:
            for (size_t i = 1; i + 1 < n; i++) tri(prim[0], prim[i], prim[i + 1]);
            break;
        case GL_QUADS:
            for (size_t i = 0; i + 3 < n; i += 4) polygon(i, 4);
            break;
        case GL_QUAD_STRIP:
            for (size_t i = 0; i + 3 < n; i += 2) {
                Vertex q[4] = {prim[i], prim[i + 1], prim[i + 3], prim[i + 2]};
                if (polygonMode == GL_LINE) { edge(q[0], q[1]); edge(q[1], q[2]); edge(q[2], q[3]); edge(q[3], q[0]); }
                else { tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
            }
            break;
        case GL_POLYGON:
            polygon(0, n);
            break;
    }
    if (mode == GL_TRIANGLES && polygonMode == GL_LINE) mode = GL_LINES;
    if (mode == GL_TRIANGLES && polygonMode == GL_POINT) mode = GL_POINTS;
    if (!batching || mode == GL_LINE_STRIP || mode == GL_LINE_LOOP) { draw(mode, out); return; }
    if (mode != batchMode) { draw(batchMode, batch); batch.clear(); batchMode = mode; }
    batch.insert(batch.end(), out.begin(), out.end());
}

extern "C" {

void vim3d_glBegin(GLenum mode) {
    if (!record(OP_BEGIN, (GLfloat) mode)) return;
    beginMode = mode;
    inBegin = true;
    prim.clear();
}

void vim3d_glEnd(void) {
    if (!record(OP_END) || !inBegin) return;
    inBegin = false;
    flush();
}

void vim3d_glVertex3f(GLfloat x, GLfloat y, GLfloat z) {
    if (!record(OP_VERTEX, x, y, z) || !inBegin) return;
    Vertex v = {{x, y, z},
                {curColor[0], curColor[1], curColor[2], curColor[3]},
                {curNormal[0], curNormal[1], curNormal[2]},
                {curTex[0], curTex[1]}};
    prim.push_back(v);
}

void vim3d_glVertex2f(GLfloat x, GLfloat y) { vim3d_glVertex3f(x, y, 0); }

void vim3d_glNormal3f(GLfloat x, GLfloat y, GLfloat z) {
    if (!record(OP_NORMAL, x, y, z)) return;
    curNormal[0] = x; curNormal[1] = y; curNormal[2] = z;
}

/* vim3d's textures are 2D */
void vim3d_glTexCoord3f(GLfloat s, GLfloat t, GLfloat r) {
    if (!record(OP_TEXCOORD, s, t, r)) return;
    curTex[0] = s; curTex[1] = t;
}

void vim3d_glColor4f(GLfloat r, GLfloat g, GLfloat b, GLfloat a) {
    if (!record(OP_COLOR, r, g, b, a)) return;
    curColor[0] = r; curColor[1] = g; curColor[2] = b; curColor[3] = a;
    if (!inBegin) glColor4f(r, g, b, a);
}

void vim3d_glColor3f(GLfloat r, GLfloat g, GLfloat b) { vim3d_glColor4f(r, g, b, 1); }
void vim3d_glColor3d(GLdouble r, GLdouble g, GLdouble b) { vim3d_glColor4f(r, g, b, 1); }

void vim3d_glColor3i(GLint r, GLint g, GLint b) {
    const double m = 2147483647.0;
    vim3d_glColor4f(r / m, g / m, b / m, 1);
}

/* WebGL has no polygon modes; glEnd draws edges or points itself */
void vim3d_glPolygonMode(GLenum, GLenum mode) { polygonMode = mode; }

/* WebGL shading is always smooth */
void vim3d_glShadeModel(GLenum) {}

GLuint vim3d_glGenLists(GLsizei range) {
    GLuint first = nextList;
    nextList += range;
    for (GLsizei i = 0; i < range; i++) lists[first + i];
    return first;
}

void vim3d_glNewList(GLuint list, GLenum mode) {
    recording = &lists[list];
    recording->clear();
    executeWhileRecording = (mode == GL_COMPILE_AND_EXECUTE);
}

void vim3d_glEndList(void) { recording = NULL; }

void vim3d_glCallList(GLuint list) {
    std::map<GLuint, std::vector<Op> >::iterator it = lists.find(list);
    if (it == lists.end() || recording == &it->second) return;
    const std::vector<Op> ops = it->second;
    /* a list holds only geometry, so its primitives draw as one batch per mode */
    const bool outer = !batching;
    batching = true;
    for (size_t i = 0; i < ops.size(); i++) {
        const Op &o = ops[i];
        switch (o.op) {
            case OP_BEGIN: vim3d_glBegin((GLenum) o.a); break;
            case OP_END: vim3d_glEnd(); break;
            case OP_VERTEX: vim3d_glVertex3f(o.a, o.b, o.c); break;
            case OP_NORMAL: vim3d_glNormal3f(o.a, o.b, o.c); break;
            case OP_TEXCOORD: vim3d_glTexCoord3f(o.a, o.b, o.c); break;
            case OP_COLOR: vim3d_glColor4f(o.a, o.b, o.c, o.d); break;
        }
    }
    if (!outer) return;
    batching = false;
    draw(batchMode, batch);
    batch.clear();
}

void vim3d_glDeleteLists(GLuint list, GLsizei range) {
    for (GLsizei i = 0; i < range; i++) lists.erase(list + i);
}

/* lights and materials: the emulation aborts on what it does not model, so
 * spots and attenuation go to post.js (which adds them to its shader) and
 * emission is left out */

void vim3d_glLightf(GLenum light, GLenum pname, GLfloat param) {
    EM_ASM(vim3dLight($0, $1, [$2]), light - GL_LIGHT0, pname, param);
}

void vim3d_glLightfv(GLenum light, GLenum pname, const GLfloat *params) {
    if (pname == GL_AMBIENT || pname == GL_DIFFUSE || pname == GL_SPECULAR || pname == GL_POSITION)
        glLightfv(light, pname, params);
    else if (pname == GL_SPOT_DIRECTION)
        EM_ASM(vim3dLight($0, $1, [$2, $3, $4]), light - GL_LIGHT0, pname, params[0], params[1], params[2]);
    else
        vim3d_glLightf(light, pname, params[0]);
}

void vim3d_glMaterialfv(GLenum face, GLenum pname, const GLfloat *params) {
    if (face != GL_FRONT && face != GL_FRONT_AND_BACK) return;
    if (pname == GL_AMBIENT || pname == GL_DIFFUSE || pname == GL_SPECULAR || pname == GL_SHININESS)
        glMaterialfv(face, pname, params);
}

void vim3d_glMaterialf(GLenum face, GLenum pname, GLfloat param) {
    GLfloat v[4] = {param, 0, 0, 0};
    vim3d_glMaterialfv(face, pname, v);
}

}

void vim3d_glGetIntegerv(GLenum pname, GLint *params) {
    if (pname == GL_POLYGON_MODE) { params[0] = params[1] = polygonMode; return; }
    glGetIntegerv(pname, params);
}
