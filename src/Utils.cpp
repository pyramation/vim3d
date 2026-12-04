#include "Utils.h"
#include <stdexcept>

namespace {

template<typename... Args>
void appendFormat(String &text, const char *format, Args... args) {
    int size = snprintf(NULL, 0, format, args...);
    if (size < 0) throw std::runtime_error("could not format scene");
    String::size_type start = text.size();
    text.resize(start + size + 1);
    if (snprintf(&text[start], size + 1, format, args...) != size)
        throw std::runtime_error("could not format scene");
    text.resize(start + size);
}

}  // namespace

Utils::Utils() {}


String Utils::matrix(Object * o) {
    String text;
    appendFormat(text, "matrix %f %f %f %f %f %f %f %f %f %f %f %f %f %f %f %f\n\n",
            o->M.a00,  o->M.a01, o->M.a02, o->M.a03,
            o->M.a10,  o->M.a11, o->M.a12, o->M.a13,
            o->M.a20,  o->M.a21, o->M.a22, o->M.a23,
            o->M.a30,  o->M.a31, o->M.a32, o->M.a33);
    return text;
}

String Utils::GeoProperties(Geo * g) {
    String text = "#geometry\n";
    if (g->group) {
        text += "obj group ";
        for(unsigned int j=0;j<g->objs.size();j++) text += g->objs[j]->name + ' ';
        text += '\n';
    } else if (g->copy) text += "copy " + g->Target->name + ' ' + g->Template->name + '\n';
    else if (P(g) && (P(g)->filepath.size() > 0)) text += "file " + P(g)->filepath + '\n';
    else if (isSphere(g)) {
        text += "add sphere\n";
    } else if (isCube(g)) {
        text += "add cube\n";
    } else if (isGrid(g)) {
        Grid * grid = (Grid*)g;
        appendFormat(text, "add grid %d %d %f %f %f\n", grid->dx, grid->dz, grid->segmentSize, grid->tx, grid->tz);
    } else if (P(g) && !CV(g)) {
        P(g)->filepath = String(String("objects/objs/") + g->name + String(".obj"));
        P(g)->writeOBJ(P(g)->filepath);
        text += "file " + P(g)->filepath + '\n';
    } else if (CV(g)) {
        text += "begin draw\n";
        for(unsigned int i=0;i<CV(g)->points.size();i++) {
            appendFormat(text, "%f %f %f\n", CV(g)->points[i].x, CV(g)->points[i].y, CV(g)->points[i].z);
        }
        text += "end\n";
    } else text += "add geo\n";
    text += "name " + g->name + '\n';
    if (g->history.size() > 0) {
        for(unsigned int i=0;i<g->history.size();i++) {
            text += g->history[i] + '\n';
        }
    }
    if (g->child) {
        text += "obj child " + g->parent->name + ' ' + g->name + '\n';
    }
    appendFormat(text, "diffuse %f %f %f %f\n", g->diffuse[0], g->diffuse[1], g->diffuse[2], g->diffuse[3]);
    appendFormat(text, "specular %f %f %f %f\n", g->specular[0], g->specular[1], g->specular[2], g->specular[3]);
    appendFormat(text, "ambient %f %f %f %f\n", g->ambient[0], g->ambient[1], g->ambient[2], g->ambient[3]);
    appendFormat(text, "reflection %f %f %f\n", g->reflection[0], g->reflection[1], g->reflection[2]);
    appendFormat(text, "refraction %f\n", g->refractiveIndex);
    appendFormat(text, "shininess %f \n", g->shininess[0]);
    appendFormat(text, "emission %f %f %f %f\n", g->emission[0], g->emission[1], g->emission[2], g->emission[3]);
    text += matrix(O(g)) + '\n';
    if (g->tex) text += "texture " + g->tex->filepath + '\n';
    return text;
}

String Utils::CamProperties(Camera * c) {
    String text = "#camera\n";
    /* the camera every scene starts with is selected, not made again */
    if (c->name == "Cam0") text += "s Cam0\n";
    else text += "add camera\nname " + c->name + '\n';
    appendFormat(text, "znear %f\n", c->zNear);
    appendFormat(text, "zfar %f\n", c->zFar);
    appendFormat(text, "fovy %f\n", c->fovy);
    appendFormat(text, "position %f %f %f\n", c->eye.x, c->eye.y, c->eye.z);
    appendFormat(text, "camera lookat %f %f %f\n", c->focus.x, c->focus.y, c->focus.z);
    appendFormat(text, "up %f %f %f\n", c->up.x, c->up.y, c->up.z);
    text += matrix(O(c));
    return text;
}

/* LIGHT TYPE needed */
String Utils::LightProperties(Light * l) {
    String text = "#light\nadd light\nname " + l->name + '\n';
    appendFormat(text, "diffuse %f %f %f %f\n", l->diffuse[0], l->diffuse[1], l->diffuse[2], l->diffuse[3]);
    appendFormat(text, "specular %f %f %f %f\n", l->specular[0], l->specular[1], l->specular[2], l->specular[3]);
    appendFormat(text, "ambient %f %f %f %f\n", l->ambient[0], l->ambient[1], l->ambient[2], l->ambient[3]);
    appendFormat(text, "light constant %f\n", l->constant);
    appendFormat(text, "light linear %f\n", l->linear);
    appendFormat(text, "light quadratic %f\n", l->quadratic);
    appendFormat(text, "light ltype %d\n", l->ltype);
    appendFormat(text, "light cutoff %f\n", l->cutoff);
    appendFormat(text, "light spot %f %f %f\n", l->spotDir[0], l->spotDir[1], l->spotDir[2]);
    text += matrix(O(l));
    return text;
}

#define is(x) (!param.compare(String(x)))
int Utils::Param(String param) {

    if      (is("tx")) return TX; 
    else if (is("ty")) return TY; 
    else if (is("tz")) return TZ;

    else if (is("rx")) return RX; 
    else if (is("ry")) return RY; 
    else if (is("rz")) return RZ;

    else if (is("diffr")) return KD_R;
    else if (is("diffg")) return KD_G;
    else if (is("diffb")) return KD_B;
    else if (is("diffa")) return KD_A;

    else if (is("specr")) return KS_R;
    else if (is("specg")) return KS_G;
    else if (is("specb")) return KS_B;
    else if (is("speca")) return KS_A;

    else if (is("ambr")) return KA_R;
    else if (is("ambg")) return KA_G;
    else if (is("ambb")) return KA_B;
    else if (is("amba")) return KA_A;

    else if (is("shine")) return KSHINE;

    else if (is("lookat")) return LOOKAT;
    else if (is("pos")) return POS;
    else if (is("update")) return UPDATE;

    return 0;
}

String Utils::Param(int param) {
    String a = String();
    switch(param) {
        case TX: a = String("tx");break;
        case TY: a = String("ty");break;
        case TZ: a = String("tz");break;

        case RX: a = String("rx");break;
        case RY: a = String("ry");break;
        case RZ: a = String("rz");break;

        case SX: a = String("sx");break;
        case SY: a = String("sy");break;
        case SZ: a = String("sz");break;

        case KD_R: a = String("diffr");break;
        case KD_G: a = String("diffg");break;
        case KD_B: a = String("diffb");break;
        case KD_A: a = String("diffa");break;

        case KS_R: a = String("specr");break;
        case KS_G: a = String("specg");break;
        case KS_B: a = String("specb");break;
        case KS_A: a = String("speca");break;

        case KA_R: a = String("ambr");break;
        case KA_G: a = String("ambg");break;
        case KA_B: a = String("ambb");break;
        case KA_A: a = String("amba");break;

        case LOOKAT: a = String("lookat");break;
        case POS: a = String("pos");break;
        case UPDATE: a = String("update");break;

    }
    return a;
}

void Utils::writeMTL(FILE * fd, Material &mat) {
    fprintf(fd, "newmtl %s\n", mat.name.c_str());
    fprintf(fd, "Ka %f %f %f\n", mat.ambient[0], mat.ambient[1], mat.ambient[2]);
    fprintf(fd, "Kd %f %f %f\n", mat.diffuse[0], mat.diffuse[1], mat.diffuse[2]);
    fprintf(fd, "Ks %f %f %f\n", mat.specular[0], mat.specular[1], mat.specular[2]);
    fprintf(fd, "Tr %f\n", mat.ambient[3]);
    fprintf(fd, "Ns %f\n", mat.shininess);
    if (mat.texture) fprintf(fd, "map_Ka %s\n", mat.texture->filepath.c_str());
    fprintf(fd, "refr %f\n", mat.refractiveIndex);
    fprintf(fd, "refl %f %f %f\n", mat.reflection[0], mat.reflection[1], mat.reflection[2]);
}

Utils::~Utils() {}
