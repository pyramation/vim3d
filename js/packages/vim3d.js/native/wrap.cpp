/* GL calls WebGL 1 takes differently from desktop GL: textures that repeat
 * must be power-of-two sized, there is no glReadBuffer, a read of the screen
 * must be RGBA, and exit() has to stop the browser's callbacks too. */
#define VIM3D_COMPAT_IMPL
#include "compat.h"

#include <emscripten.h>
#include <string.h>
#include <vector>

static GLsizei pow2(GLsizei n) { GLsizei p = 1; while (p < n) p <<= 1; return p; }

static int pixelBytes(GLenum format, GLenum type) {
    if (type != GL_UNSIGNED_BYTE) return 0;
    switch (format) {
    case GL_RGBA: return 4;
    case GL_RGB: return 3;
    case GL_LUMINANCE_ALPHA: return 2;
    case GL_LUMINANCE: case GL_ALPHA: return 1;
    }
    return 0;
}

static int rowBytes(GLsizei width, int bytes, GLenum alignmentName) {
    GLint alignment = 4;
    glGetIntegerv(alignmentName, &alignment);
    return (width * bytes + alignment - 1) / alignment * alignment;
}

extern "C" {

void vim3d_glTexImage2D(GLenum target, GLint level, GLint internalformat, GLsizei width, GLsizei height,
                        GLint border, GLenum format, GLenum type, const void *pixels) {
    const int bytes = pixelBytes(format, type);
    const GLsizei w = pow2(width), h = pow2(height);
    if (target != GL_TEXTURE_2D || !pixels || !bytes || (w == width && h == height)) {
        glTexImage2D(target, level, internalformat, width, height, border, format, type, pixels);
        return;
    }
    const int stride = rowBytes(width, bytes, GL_UNPACK_ALIGNMENT);
    const GLubyte *src = (const GLubyte *) pixels;
    std::vector<GLubyte> scaled((size_t) w * h * bytes);
    for (GLsizei y = 0; y < h; y++)
        for (GLsizei x = 0; x < w; x++)
            memcpy(&scaled[((size_t) y * w + x) * bytes],
                   src + (size_t) (y * height / h) * stride + (size_t) (x * width / w) * bytes, bytes);
    GLint alignment;
    glGetIntegerv(GL_UNPACK_ALIGNMENT, &alignment);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexImage2D(target, level, internalformat, w, h, border, format, type, scaled.data());
    glPixelStorei(GL_UNPACK_ALIGNMENT, alignment);
}

void vim3d_glReadBuffer(GLenum) {}

void vim3d_glReadPixels(GLint x, GLint y, GLsizei width, GLsizei height, GLenum format, GLenum type, void *pixels) {
    if (format != GL_RGB || type != GL_UNSIGNED_BYTE) {
        glReadPixels(x, y, width, height, format, type, pixels);
        return;
    }
    std::vector<GLubyte> rgba((size_t) width * height * 4);
    GLint alignment;
    glGetIntegerv(GL_PACK_ALIGNMENT, &alignment);
    glPixelStorei(GL_PACK_ALIGNMENT, 4);
    glReadPixels(x, y, width, height, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
    glPixelStorei(GL_PACK_ALIGNMENT, alignment);
    const int stride = rowBytes(width, 3, GL_PACK_ALIGNMENT);
    GLubyte *dst = (GLubyte *) pixels;
    for (GLsizei row = 0; row < height; row++)
        for (GLsizei col = 0; col < width; col++)
            memcpy(dst + (size_t) row * stride + col * 3, &rgba[((size_t) row * width + col) * 4], 3);
}

void vim3d_exit(int status) {
    emscripten_force_exit(status);
    __builtin_unreachable();
}

}
