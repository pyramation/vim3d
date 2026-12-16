#include "Scene.h"

int main(int argc, char* argv[]) {

    Scene *scene = new Scene();
    int status = scene->go(argc, argv);
    delete scene;
    return status;
}
