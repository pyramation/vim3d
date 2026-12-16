#include <spawn.h>
#include <sys/wait.h>
#include <fcntl.h>
#include <unistd.h>
extern char **environ;
#include <math.h>
#include "Texture.h"
#include <string.h>
#include "third_party/stb_image.h"
#include "Scene.h"

Texture::Texture() {
    active = false;
    textureLoaded = false;
    filepath = String();
    name = Scene::name(String("Texture"));
    type = TEXTURE_TYPE;
    image=NULL;
}

Texture * Texture::addTexture(String filename) {
    Texture * tex = NULL;
    if (!(tex=T(Scene::getObjectByFile(filename)))) {
        tex = new Texture();
        tex->filepath = filename;
        Scene::addTexture(tex);
    }
    return tex;
}

void Texture::checkers() {
    if (!textureLoaded) {
        printf("making checkers\n");
        w = h = 100;
        texture = new GLubyte[4*w*h];
        printf("h: %d, w: %d\n", h, w);
        for (int i = 0 ; i < h*w ; i++) {
            texture[i*4 + 0] = (GLubyte) i*4 % 255;
            texture[i*4 + 1] = (GLubyte) i*3 % 255;
            texture[i*4 + 2] = (GLubyte) i % 255;
            texture[i*4 + 3] = 255;
        }
        textureLoaded = true;
    }
}


/* A picture the built-in reader does not know (WebP, TIFF, HEIC, AVIF, ...), as a PNG made by a converter on
 * this machine: ffmpeg when there is one, else macOS's sips. The converter is run with its arguments as they
 * are, never through a shell, so a file's name is only ever a name. NULL when neither could. */
static unsigned char * convertedLoad(const String &path, int *w, int *h) {
    char folder[] = "/tmp/vim3d-texture-XXXXXX";
    if (!mkdtemp(folder)) return NULL;
    String png = String(folder) + "/texture.png";
    const char *ffmpeg[] = {"ffmpeg", "-v", "error", "-y", "-i", path.c_str(), "-frames:v", "1", png.c_str(), NULL};
    const char *sips[] = {"sips", "-s", "format", "png", path.c_str(), "--out", png.c_str(), NULL};
    const char **tried[] = {ffmpeg, sips};
    unsigned char *read = NULL;
    for (int k = 0; k < 2 && !read; k++) {
        pid_t pid;
        posix_spawn_file_actions_t quiet;
        posix_spawn_file_actions_init(&quiet);
        posix_spawn_file_actions_addopen(&quiet, 1, "/dev/null", O_WRONLY, 0);
        posix_spawn_file_actions_addopen(&quiet, 2, "/dev/null", O_WRONLY, 0);
        if (posix_spawnp(&pid, tried[k][0], &quiet, NULL, (char * const *) tried[k], environ) == 0) {
            int status = 0;
            waitpid(pid, &status, 0);
            int n = 0;
            if (WIFEXITED(status) && WEXITSTATUS(status) == 0) read = stbi_load(png.c_str(), w, h, &n, 4);
        }
        posix_spawn_file_actions_destroy(&quiet);
    }
    unlink(png.c_str());
    rmdir(folder);
    return read;
}

void Texture::readTexture() {
    if (!textureLoaded) {
        if (!filepath.length()) {
            printf("no filepath for texture\n");
            return;
        }
        printf("Reading texture...%s\n",filepath.c_str());
        /* PNG, JPG, PPM, BMP, TGA, GIF, HDR, PSD, PIC and PNM as they are, as RGBA; anything else ffmpeg or
         * sips can read (WebP, TIFF, HEIC, AVIF, ...) by way of a PNG */
        int n = 0;
        unsigned char * read = stbi_load(filepath.c_str(), &w, &h, &n, 4);
        String why = read ? String() : String(stbi_failure_reason() ? stbi_failure_reason() : "unreadable");
        if (!read && access(filepath.c_str(), R_OK) == 0) read = convertedLoad(filepath, &w, &h);
        if (read) {
            texture = new GLubyte[4*w*h];
            memcpy(texture, read, 4*w*h);
            stbi_image_free(read);
            printf("h: %d, w: %d\n", h, w);
        } else {
            fprintf(stderr, "texture %s: %s, and no ffmpeg or sips here could convert it\n", filepath.c_str(), why.c_str());
            checkers();
        }
    }
}


void Texture::initializeTexture() {
    if (!textureLoaded) {
        readTexture();

        glPixelStorei(GL_UNPACK_ALIGNMENT,1);

        /* Now, set up all the stuff for texturing, per page 399 */
        glGenTextures(1, &texName) ;
        glBindTexture(GL_TEXTURE_2D, texName) ;

        bool mipmaps = false;

        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT) ;
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT) ;
        //glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE) ;
        //glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE) ;
        if (mipmaps) {
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR) ;
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR) ;
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST) ;
            glTexParameteri(GL_TEXTURE_2D, GL_GENERATE_MIPMAP, GL_TRUE);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_BASE_LEVEL, 0);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAX_LEVEL, 4);

            gluBuild2DMipmaps(GL_TEXTURE_2D, GL_RGBA, w, h, GL_RGBA, GL_UNSIGNED_BYTE, texture);
        } else {
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST) ;
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST) ;
            glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, texture) ;
        }
        /* don't this this anymore */
        delete texture;
        textureLoaded = true;
        printf("texture initialized...\n");
    }
}

void Texture::EnableBind() {
    glEnable(GL_TEXTURE_2D) ;
    // GL_REPLACE -> no lighting
    //glTexEnvf(GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_REPLACE) ;
    glTexEnvf(GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE) ;
    glBindTexture(GL_TEXTURE_2D, texName) ;
    //glColor3f(0.0,0.0,0.0) ;
    //err = glGetError() ; assert(err == GL_NO_ERROR) ;
}

void Texture::Disable() {
    //err = glGetError() ; assert(err == GL_NO_ERROR) ;
    glDisable(GL_TEXTURE_2D) ;
}

Texture::~Texture() { if (textureLoaded) glDeleteTextures(1, &texName); }
