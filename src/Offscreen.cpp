/* Recording into a framebuffer object: frames of the size asked for, whatever the
 * screen, with the window hidden. Fixed-function OpenGL with the EXT framebuffer
 * calls, which macOS's OpenGL and Mesa both have. */
#if defined(__APPLE__)
#include <OpenGL/gl.h>
#include <OpenGL/glext.h>
#else
#define GL_GLEXT_PROTOTYPES 1
#include <GL/gl.h>
#include <GL/glext.h>
#endif
#include <stdio.h>
#include <string.h>
#include "Offscreen.h"

namespace Offscreen {

static GLuint frame = 0, colour = 0, depth = 0;
static bool ready = false;

bool open(int width, int height) {
    const char *have = (const char *) glGetString(GL_EXTENSIONS);
    if (!have || !strstr(have, "GL_EXT_framebuffer_object")) return false;
    GLint largest = 0;
    glGetIntegerv(GL_MAX_RENDERBUFFER_SIZE_EXT, &largest);
    if (width > largest || height > largest) {
        fprintf(stderr, "record: %dx%d is more than this OpenGL draws (%d at most)\n", width, height, largest);
        return false;
    }
    glGenFramebuffersEXT(1, &frame);
    glBindFramebufferEXT(GL_FRAMEBUFFER_EXT, frame);
    glGenRenderbuffersEXT(1, &colour);
    glBindRenderbufferEXT(GL_RENDERBUFFER_EXT, colour);
    glRenderbufferStorageEXT(GL_RENDERBUFFER_EXT, GL_RGBA8, width, height);
    glFramebufferRenderbufferEXT(GL_FRAMEBUFFER_EXT, GL_COLOR_ATTACHMENT0_EXT, GL_RENDERBUFFER_EXT, colour);
    glGenRenderbuffersEXT(1, &depth);
    glBindRenderbufferEXT(GL_RENDERBUFFER_EXT, depth);
    glRenderbufferStorageEXT(GL_RENDERBUFFER_EXT, GL_DEPTH_COMPONENT24, width, height);
    glFramebufferRenderbufferEXT(GL_FRAMEBUFFER_EXT, GL_DEPTH_ATTACHMENT_EXT, GL_RENDERBUFFER_EXT, depth);
    ready = glCheckFramebufferStatusEXT(GL_FRAMEBUFFER_EXT) == GL_FRAMEBUFFER_COMPLETE_EXT;
    if (!ready) {
        glBindFramebufferEXT(GL_FRAMEBUFFER_EXT, 0);
        glDeleteRenderbuffersEXT(1, &colour);
        glDeleteRenderbuffersEXT(1, &depth);
        glDeleteFramebuffersEXT(1, &frame);
    }
    return ready;
}

void bind() {
    if (ready) glBindFramebufferEXT(GL_FRAMEBUFFER_EXT, frame);
}

void readFrom() {
    if (ready) glReadBuffer(GL_COLOR_ATTACHMENT0_EXT);
}

}  // namespace Offscreen
