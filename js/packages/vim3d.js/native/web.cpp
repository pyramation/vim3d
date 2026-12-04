/* Entry points the JavaScript side of vim3d.js calls into. */
#include <emscripten.h>

#include "Scene.h"
#include "Term.h"

extern "C" {

EMSCRIPTEN_KEEPALIVE void vim3d_resize(int width, int height) {
    glutReshapeWindow(width, height);
}

EMSCRIPTEN_KEEPALIVE void vim3d_command(const char *line) {
    String text(line);
    Term::parse(text, false);
    glutPostRedisplay();
}

EMSCRIPTEN_KEEPALIVE void vim3d_load(const char *path) {
    Scene::loadScene(String(path));
    glutPostRedisplay();
}

}
