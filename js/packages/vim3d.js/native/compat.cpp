/* What WebGL and Emscripten's legacy GL emulation leave out of the GL/GLU/GLUT
 * vim3d calls, rebuilt on what the emulation does have. */
#include "compat.h"

#include <errno.h>
#include <math.h>
#include <spawn.h>
#include <vector>

#include "font8x13.h"

extern "C" {

/* missing GL entry points */

void glGetDoublev(GLenum pname, GLdouble *params) {
    GLfloat f[16];
    glGetFloatv(pname, f);
    for (int i = 0; i < 16; i++) params[i] = f[i];
}

void glPixelZoom(GLfloat, GLfloat) {}

static const GLenum savedCaps[] = {GL_LIGHTING, GL_COLOR_MATERIAL, GL_TEXTURE_2D, GL_DEPTH_TEST, GL_BLEND,
                                   GL_LIGHT0, GL_LIGHT1, GL_LIGHT2, GL_LIGHT3, GL_LIGHT4, GL_LIGHT5, GL_LIGHT6, GL_LIGHT7};
static const int savedCount = sizeof(savedCaps) / sizeof(savedCaps[0]);
static std::vector<std::vector<GLboolean> > attribStack;

void glPushAttrib(GLbitfield) {
    std::vector<GLboolean> s(savedCount);
    for (int i = 0; i < savedCount; i++) s[i] = glIsEnabled(savedCaps[i]);
    attribStack.push_back(s);
}

void glPopAttrib(void) {
    if (attribStack.empty()) return;
    std::vector<GLboolean> &s = attribStack.back();
    for (int i = 0; i < savedCount; i++) {
        if (s[i]) glEnable(savedCaps[i]);
        else glDisable(savedCaps[i]);
    }
    attribStack.pop_back();
}

void glGenFramebuffersEXT(GLsizei n, GLuint *ids) { glGenFramebuffers(n, ids); }
void glDeleteFramebuffersEXT(GLsizei n, const GLuint *ids) { glDeleteFramebuffers(n, ids); }
void glBindFramebufferEXT(GLenum target, GLuint id) { glBindFramebuffer(target, id); }
GLenum glCheckFramebufferStatusEXT(GLenum target) { return glCheckFramebufferStatus(target); }
void glGenRenderbuffersEXT(GLsizei n, GLuint *ids) { glGenRenderbuffers(n, ids); }
void glDeleteRenderbuffersEXT(GLsizei n, const GLuint *ids) { glDeleteRenderbuffers(n, ids); }
void glBindRenderbufferEXT(GLenum target, GLuint id) { glBindRenderbuffer(target, id); }
void glRenderbufferStorageEXT(GLenum target, GLenum format, GLsizei w, GLsizei h) { glRenderbufferStorage(target, format, w, h); }
void glFramebufferRenderbufferEXT(GLenum target, GLenum attachment, GLenum rbTarget, GLuint rb) {
    glFramebufferRenderbuffer(target, attachment, rbTarget, rb);
}

/* bitmap text: glRasterPos keeps a window position, glutBitmapCharacter draws
 * the glyph's lit runs as quads in window coordinates */

static GLfloat rasterX = 0, rasterY = 0;
static bool rasterValid = false;

static void transform(const GLfloat *m, const GLfloat *v, GLfloat *out) {
    for (int r = 0; r < 4; r++)
        out[r] = m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3];
}

void glRasterPos3f(GLfloat x, GLfloat y, GLfloat z) {
    GLfloat mv[16], pr[16], eye[4], clip[4], obj[4] = {x, y, z, 1};
    GLint vp[4];
    glGetFloatv(GL_MODELVIEW_MATRIX, mv);
    glGetFloatv(GL_PROJECTION_MATRIX, pr);
    glGetIntegerv(GL_VIEWPORT, vp);
    transform(mv, obj, eye);
    transform(pr, eye, clip);
    rasterValid = clip[3] > 0 && fabsf(clip[0]) <= clip[3] && fabsf(clip[1]) <= clip[3] && fabsf(clip[2]) <= clip[3];
    if (!rasterValid) return;
    rasterX = vp[0] + (clip[0] / clip[3] + 1) * 0.5f * vp[2];
    rasterY = vp[1] + (clip[1] / clip[3] + 1) * 0.5f * vp[3];
}

void glRasterPos2f(GLfloat x, GLfloat y) { glRasterPos3f(x, y, 0); }

void *glutBitmap8By13 = (void *) &glutBitmap8By13;

void glutBitmapCharacter(void *, int c) {
    if (!rasterValid) return;
    GLfloat x0 = floorf(rasterX), y0 = floorf(rasterY) - 3;
    rasterX += 8;
    if (c <= 32 || c > 126) return;
    const unsigned char *glyph = vim3dFont8x13[c - 32];

    GLint vp[4];
    glGetIntegerv(GL_VIEWPORT, vp);
    GLboolean lighting = glIsEnabled(GL_LIGHTING), texture = glIsEnabled(GL_TEXTURE_2D), depth = glIsEnabled(GL_DEPTH_TEST);
    glDisable(GL_LIGHTING);
    glDisable(GL_TEXTURE_2D);
    glDisable(GL_DEPTH_TEST);
    glMatrixMode(GL_PROJECTION);
    glPushMatrix();
    glLoadIdentity();
    glOrtho(vp[0], vp[0] + vp[2], vp[1], vp[1] + vp[3], -1, 1);
    glMatrixMode(GL_MODELVIEW);
    glPushMatrix();
    glLoadIdentity();

    glBegin(GL_QUADS);
    for (int row = 0; row < 14; row++) {
        unsigned char bits = glyph[row];
        for (int col = 0; col < 8;) {
            if (!(bits & (0x80 >> col))) { col++; continue; }
            int start = col;
            while (col < 8 && (bits & (0x80 >> col))) col++;
            GLfloat l = x0 + start, r = x0 + col, b = y0 + row, t = y0 + row + 1;
            glVertex2f(l, b); glVertex2f(r, b); glVertex2f(r, t); glVertex2f(l, t);
        }
    }
    glEnd();

    glPopMatrix();
    glMatrixMode(GL_PROJECTION);
    glPopMatrix();
    glMatrixMode(GL_MODELVIEW);
    if (lighting) glEnable(GL_LIGHTING);
    if (texture) glEnable(GL_TEXTURE_2D);
    if (depth) glEnable(GL_DEPTH_TEST);
}

/* GLUT solids */

static void cone(GLdouble base, GLdouble height, GLint slices, GLenum mode) {
    GLfloat slant = (GLfloat) atan2(base, height);
    GLfloat nz = sinf(slant), nr = cosf(slant);
    glBegin(mode == GL_LINE ? GL_LINES : GL_TRIANGLES);
    for (int i = 0; i < slices; i++) {
        GLfloat a0 = 2 * M_PI * i / slices, a1 = 2 * M_PI * (i + 1) / slices;
        GLfloat x0 = cosf(a0), y0 = sinf(a0), x1 = cosf(a1), y1 = sinf(a1);
        if (mode == GL_LINE) {
            glVertex3f(x0 * base, y0 * base, 0); glVertex3f(0, 0, height);
            glVertex3f(x0 * base, y0 * base, 0); glVertex3f(x1 * base, y1 * base, 0);
            continue;
        }
        glNormal3f(x0 * nr, y0 * nr, nz); glVertex3f(x0 * base, y0 * base, 0);
        glNormal3f(x1 * nr, y1 * nr, nz); glVertex3f(x1 * base, y1 * base, 0);
        glNormal3f((x0 + x1) * 0.5f * nr, (y0 + y1) * 0.5f * nr, nz); glVertex3f(0, 0, height);
        glNormal3f(0, 0, -1);
        glVertex3f(0, 0, 0); glVertex3f(x1 * base, y1 * base, 0); glVertex3f(x0 * base, y0 * base, 0);
    }
    glEnd();
}

void glutSolidCone(GLdouble base, GLdouble height, GLint slices, GLint) { cone(base, height, slices, GL_FILL); }
void glutWireCone(GLdouble base, GLdouble height, GLint slices, GLint) { cone(base, height, slices, GL_LINE); }

void glutSolidSphere(GLdouble radius, GLint slices, GLint stacks) {
    glBegin(GL_TRIANGLES);
    for (int i = 0; i < stacks; i++) {
        GLfloat p0 = M_PI * i / stacks - M_PI / 2, p1 = M_PI * (i + 1) / stacks - M_PI / 2;
        for (int j = 0; j < slices; j++) {
            GLfloat t0 = 2 * M_PI * j / slices, t1 = 2 * M_PI * (j + 1) / slices;
            GLfloat v[4][3] = {
                {cosf(p0) * cosf(t0), cosf(p0) * sinf(t0), sinf(p0)},
                {cosf(p0) * cosf(t1), cosf(p0) * sinf(t1), sinf(p0)},
                {cosf(p1) * cosf(t1), cosf(p1) * sinf(t1), sinf(p1)},
                {cosf(p1) * cosf(t0), cosf(p1) * sinf(t0), sinf(p1)}};
            const int tri[6] = {0, 1, 2, 0, 2, 3};
            for (int k = 0; k < 6; k++) {
                const GLfloat *n = v[tri[k]];
                glNormal3f(n[0], n[1], n[2]);
                glVertex3f(n[0] * radius, n[1] * radius, n[2] * radius);
            }
        }
    }
    glEnd();
}

/* the browser window is the canvas; it cannot hide */
void glutHideWindow(void) {}

/* no processes in the browser, so texture conversion through ffmpeg/sips is off */
int posix_spawnp(pid_t *, const char *, const posix_spawn_file_actions_t *, const posix_spawnattr_t *,
                 char *const[], char *const[]) {
    return ENOSYS;
}

}
