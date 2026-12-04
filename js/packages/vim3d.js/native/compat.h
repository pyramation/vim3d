/* Force-included (-include) into every vim3d source for the Emscripten build.
 * WebGL plus Emscripten's legacy GL emulation lacks some fixed-function and
 * GLUT calls vim3d uses; these names route them to compat.cpp and immediate.cpp instead. */
#ifndef VIM3D_COMPAT_H
#define VIM3D_COMPAT_H

#ifndef GL_GLEXT_PROTOTYPES
#define GL_GLEXT_PROTOTYPES 1
#endif
#include <GL/glut.h>
#include <GL/glext.h>
#include <stdlib.h>
#ifdef __cplusplus
#include <cstdlib>
#endif

#ifdef __cplusplus
extern "C" {
#endif

void vim3d_glBegin(GLenum mode);
void vim3d_glEnd(void);
void vim3d_glVertex3f(GLfloat x, GLfloat y, GLfloat z);
void vim3d_glVertex2f(GLfloat x, GLfloat y);
void vim3d_glColor3f(GLfloat r, GLfloat g, GLfloat b);
void vim3d_glColor3d(GLdouble r, GLdouble g, GLdouble b);
void vim3d_glColor3i(GLint r, GLint g, GLint b);
void vim3d_glColor4f(GLfloat r, GLfloat g, GLfloat b, GLfloat a);
void vim3d_glPolygonMode(GLenum face, GLenum mode);
void vim3d_glShadeModel(GLenum mode);
void vim3d_glNormal3f(GLfloat x, GLfloat y, GLfloat z);
void vim3d_glTexCoord3f(GLfloat s, GLfloat t, GLfloat r);
GLuint vim3d_glGenLists(GLsizei range);
void vim3d_glNewList(GLuint list, GLenum mode);
void vim3d_glEndList(void);
void vim3d_glCallList(GLuint list);
void vim3d_glDeleteLists(GLuint list, GLsizei range);
void vim3d_glLightf(GLenum light, GLenum pname, GLfloat param);
void vim3d_glLightfv(GLenum light, GLenum pname, const GLfloat *params);
void vim3d_glMaterialf(GLenum face, GLenum pname, GLfloat param);
void vim3d_glMaterialfv(GLenum face, GLenum pname, const GLfloat *params);
void vim3d_glGetIntegerv(GLenum pname, GLint *params);
void vim3d_glTexImage2D(GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height,
                        GLint border, GLenum format, GLenum type, const void *pixels);
void vim3d_glReadBuffer(GLenum mode);
void vim3d_glReadPixels(GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLenum type, void *pixels);
__attribute__((noreturn)) void vim3d_exit(int status);

#ifdef __cplusplus
}
#endif

#ifndef VIM3D_COMPAT_IMPL
#define glBegin vim3d_glBegin
#define glEnd vim3d_glEnd
#define glVertex3f vim3d_glVertex3f
#define glVertex2f vim3d_glVertex2f
#define glColor3f vim3d_glColor3f
#define glColor3d vim3d_glColor3d
#define glColor3i vim3d_glColor3i
#define glColor4f vim3d_glColor4f
#define glPolygonMode vim3d_glPolygonMode
#define glShadeModel vim3d_glShadeModel
#define glNormal3f vim3d_glNormal3f
#define glTexCoord3f vim3d_glTexCoord3f
#define glGenLists vim3d_glGenLists
#define glNewList vim3d_glNewList
#define glEndList vim3d_glEndList
#define glCallList vim3d_glCallList
#define glDeleteLists vim3d_glDeleteLists
#define glLightf vim3d_glLightf
#define glLightfv vim3d_glLightfv
#define glMaterialf vim3d_glMaterialf
#define glMaterialfv vim3d_glMaterialfv
#define glGetIntegerv vim3d_glGetIntegerv
#define glTexImage2D vim3d_glTexImage2D
#define glReadBuffer vim3d_glReadBuffer
#define glReadPixels vim3d_glReadPixels
#define exit vim3d_exit
#endif

#endif
