#ifndef OFFSCREEN_H
#define OFFSCREEN_H

/* Frames drawn into an off-screen buffer rather than the window (see Offscreen.cpp). */
namespace Offscreen {
    /* a buffer of this size; false when OpenGL cannot make one, and the window is used */
    bool open(int width, int height);
    /* draw into it */
    void bind();
    /* read the picture back from it */
    void readFrom();
}

#endif
