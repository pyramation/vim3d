#include <sys/stat.h>
#include "Scene.h"
#include <cerrno>
#include <fstream>
#include <map>
#include <ctype.h>
#include "Check.h"
#include "Offscreen.h"
#include "Commands.h"
#include "third_party/stb_image_write.h"

#include <string.h>
#include <stdlib.h>

#include <iostream>
#include <algorithm>

#include "Utils.h"
#include "TextFormat.h"
#include "Term.h"
#include "Func.h"
#include "vectorUtils.h"
#include "Directory.h"
#include "Operations.h"
#include "Render.h"
#include "Ray.h"
#include "Cloth.h"


Scene::Scene() {}

Scene::~Scene() {}

Server * Scene::server = NULL;
Client * Scene::client = NULL;

WindowManager * Scene::window;
Camera * Scene::camera;

unsigned long int Scene::start=0;
String Scene::recordDir = String();
unsigned long int Scene::recordFrames = 0;
unsigned long int Scene::recorded = 0;
int Scene::recordW = 0;
int Scene::recordH = 0;
bool Scene::recordPng = false;
bool Scene::offscreen = false;
bool Scene::noGL = false;
/* the window is open and taking commands */
static bool editing = false;
vector<Scene::timed_t> Scene::timed;

/* at <frame> <command ...>: the command runs when the frame clock reaches the frame */
void Scene::at(unsigned long int frame, String command) {
    timed_t one = {frame, command, Check::file, Check::line};
    timed.push_back(one);
}

void Scene::runAt(unsigned long int frame) {
    /* in the order they were written; a command may add more for this frame, which run too */
    for (unsigned int i = 0; i < timed.size(); i++) {
        if (timed[i].frame != frame) continue;
        String line = timed[i].command;
        /* checked when its at line was read; it runs as written there */
        bool checking = Check::on;
        String wasFile = Check::file;
        int wasLine = Check::line;
        Check::on = false;
        Check::file = timed[i].file;
        Check::line = timed[i].line;
        Term::parse(line, true);
        Check::on = checking;
        Check::file = wasFile;
        Check::line = wasLine;
    }
}
unsigned long int Scene::end=81000;

int Scene::gridSize = 200;
int Scene::gridStep = 20;

float Scene::bgcolor[4] = {0,0,0,0};
float Scene::gridcolor[3] = {1,1,0};
float Scene::textcolor[3] = {1,1,1};

int Scene::amount = 0;
int Scene::x_ = 0;
int Scene::y_ = 0;
int Scene::btn_ = 0;
int Scene::state_ = 0;
int Scene::w = 480;
int Scene::h = 640;
unsigned int Scene::id=0;

int Scene::displayState = DEFAULT_STATE;
int Scene::interactiveState = NO_CURR_STATE;
int Scene::drawingState = NO_INTERP;

GLint Scene::light_lookup[] = {
    GL_LIGHT0,
    GL_LIGHT1,
    GL_LIGHT2,
    GL_LIGHT3,
    GL_LIGHT4,
    GL_LIGHT5,
    GL_LIGHT6,
    GL_LIGHT7
};

String outbuf_ = String();

long unsigned int Scene::time=0;


bool Scene::toggleRMouse = false;
bool Scene::toggleMMouse = false;

Generic * selOBJ = NULL;

vector<animation_t>Scene::animations=vector<animation_t>();
vector<reference_t>Scene::references=vector<reference_t>();

Curve *Scene::curve=NULL;
gen_t Scene::allObjects = gen_t();

unsigned int Scene::newID() { id++; return id; }

String Scene::name(String name) {
    int i=0;
    String n=String();
    for(;;) {
        char num[40];
        sprintf(num, "%d", i++);
        
        n = String(name + String(num));
        if(!Scene::nameExists(allOBJS,n)) {
            break;
        }
    }
    return n;
}

void Scene::passiveMotion(int x, int y){
    if (ivMODE & EDIT_MODE) {
        Point a = window2scene(x, y);
        if (curve) curve->updateActivePoint(a.x,a.y,a.z); 
    }
}

void Scene::timerFunc(int value) {

    //if (server) server->check_fds();

    if (recordFrames) {
        /* recording: each drawn frame moves time on, in display() */
    } else if (curSTATE & PLAY) {
        if (curSTATE & RAYTRACING) {
            char s[512];
            sprintf(s, "Out/render%05lu.ppm", time);
            Render::RayTrace(String(s));
            if (time >= Render::end) curSTATE&=~RAYTRACING;
        }
        if (curSTATE & RENDERING) {
            char s[512];
            sprintf(s, "Out/screen%05lu.ppm", time);
            Render::CurrentScreen(String(s), 0,0,w,h);
            if (time >= Render::end) curSTATE&=~RENDERING;
        }
        time++;
        runAt(time);
        animCallbackFunc();
        refCallbackFunc();
        glutPostRedisplay();
    }
    glutTimerFunc(1000/SCENE_FPS, timerFunc, 1);
}

float getAnim(vector <animation_t> &animations, int i, long unsigned int time) {
    return animations[i].scalar*animations[i].chan->points[(int (time*animations[i].freqscalar + animations[i].timeShift)) % animations[i].chan->points.size()].y + animations[i].offset; }
#define diff(i) getAnim(animations, i, time-1)-getAnim(animations, i, time)
#define anim(i) getAnim(animations, i, time)
#define animOBJ animations[i].object
    float clamp01(float a) { if (a < 0.0f) return 0.0f; if (a > 1.0f) return 1.0f; return a;}

    void Scene::animCallbackFunc() {
        float degs = 0.0f;
        if (animations.size() <= 0) return;
        for(unsigned int i=0;i<animations.size();i++) {
            if (!(animations[i].start <= time && time <= animations[i].end)) continue;
            if (animations[i].param != UPDATE && animations[i].chan->points.empty()) continue;
            switch(animations[i].param) {
                case TX: if (isCamera(animOBJ)) C(animOBJ)->eye.x = anim(i); else animOBJ->M.a03 = anim(i); break;
                case TY: if (isCamera(animOBJ)) C(animOBJ)->eye.y = anim(i); else animOBJ->M.a13 = anim(i); break;
                case TZ: if (isCamera(animOBJ)) C(animOBJ)->eye.z = anim(i); else animOBJ->M.a23 = anim(i); break;
                case RX: degs = diff(i); if (isCamera(animOBJ)) { C(animOBJ)->tilt(degs);} else if (isObject(animOBJ)) { Point a (1,0,0); O(animOBJ)->rotateObj(degs, a);} break;
                case RY: degs = diff(i); if (isCamera(animOBJ)) { C(animOBJ)->pan(degs);} else if (isObject(animOBJ)) { Point a (0,1,0); O(animOBJ)->rotateObj(degs, a);} break;
                case RZ: degs = diff(i); if (isCamera(animOBJ)) { C(animOBJ)->roll(degs);} else if (isObject(animOBJ)) { Point a (0,0,1); O(animOBJ)->rotateObj(degs, a);} break;
                case SX: break;
                case SY: break;
                case SZ: break;
                case LOOKAT: break;
                             /* diffuse */
                case KD_R: if (isGeo(animOBJ)) G(animOBJ)->diffuse[0] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->diffuse[0] = clamp01(anim(i)); break;
                case KD_G: if (isGeo(animOBJ)) G(animOBJ)->diffuse[1] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->diffuse[1] = clamp01(anim(i)); break;
                case KD_B: if (isGeo(animOBJ)) G(animOBJ)->diffuse[2] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->diffuse[2] = clamp01(anim(i)); break;
                case KD_A: if (isGeo(animOBJ)) G(animOBJ)->diffuse[3] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->diffuse[3] = clamp01(anim(i)); break;
                               /* specular */
                case KS_R: if (isGeo(animOBJ)) G(animOBJ)->specular[0] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->specular[0] = clamp01(anim(i)); break;
                case KS_G: if (isGeo(animOBJ)) G(animOBJ)->specular[1] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->specular[1] = clamp01(anim(i)); break;
                case KS_B: if (isGeo(animOBJ)) G(animOBJ)->specular[2] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->specular[0] = clamp01(anim(i)); break;
                case KS_A: if (isGeo(animOBJ)) G(animOBJ)->specular[3] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->specular[3] = clamp01(anim(i)); break;

                               /* ambient */
                case KA_R: if (isGeo(animOBJ)) G(animOBJ)->ambient[0] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->ambient[0] = clamp01(anim(i)); break;
                case KA_G: if (isGeo(animOBJ)) G(animOBJ)->ambient[1] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->ambient[1] = clamp01(anim(i)); break;
                case KA_B: if (isGeo(animOBJ)) G(animOBJ)->ambient[2] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->ambient[2] = clamp01(anim(i)); break;
                case KA_A: if (isGeo(animOBJ)) G(animOBJ)->ambient[3] = clamp01(anim(i)); else if (isLight(animOBJ)) L(animOBJ)->ambient[3] = clamp01(anim(i)); break;

                               /* shininess */
                case KSHINE: if (isGeo(animOBJ)) G(animOBJ)->shininess[0] = anim(i); break;
				
					/*cloth*/
				case UPDATE: ((Cloth*)G(animations[i].object)->p)->updateDistribution(time); break;
            }
        }
    }

#define refOBJ references[i].refObject
float getRefValue(vector <reference_t> &references, int i, int param, long unsigned int time) {
    float val = 0.0f;
    switch(param) {
        case TX: if (isCamera(refOBJ)) val = C(refOBJ)->eye.x; else if (isObject(refOBJ)) val = O(refOBJ)->M.a03; else if (isPoly(refOBJ)) val = PL(refOBJ)->vertices[time % PL(refOBJ)->vertices.size()].x; break;
        case TY: if (isCamera(refOBJ)) val = C(refOBJ)->eye.y; else if (isObject(refOBJ)) val = O(refOBJ)->M.a13; else if (isPoly(refOBJ)) val = PL(refOBJ)->vertices[time % PL(refOBJ)->vertices.size()].y; break;
        case TZ: if (isCamera(refOBJ)) val = C(refOBJ)->eye.z; else if (isObject(refOBJ)) val = O(refOBJ)->M.a23; else if (isPoly(refOBJ)) val = PL(refOBJ)->vertices[time % PL(refOBJ)->vertices.size()].z; break;
    }
    return references[i].scalar * val + references[i].offset;
}
#define ref(i) getRefValue(references, i, references[i].paramRef, ((references[i].freqscalar*time)+references[i].timeShift))
#define tOBJ references[i].targObject
void Scene::refCallbackFunc(){
    if (references.size()<=0)return; 

    for(unsigned int i=0; i<references.size();i++) {
        if (!(references[i].start <= time && time <= references[i].end)) continue;
        switch(references[i].paramTarget) {
            case TX: if (isCamera(tOBJ)) C(tOBJ)->eye.x = ref(i); else if (isObject(tOBJ)) O(tOBJ)->M.a03 = ref(i); break;
            case TY: if (isCamera(tOBJ)) C(tOBJ)->eye.y = ref(i); else if (isObject(tOBJ)) O(tOBJ)->M.a13 = ref(i); break;
            case TZ: if (isCamera(tOBJ)) C(tOBJ)->eye.z = ref(i); else if (isObject(tOBJ)) O(tOBJ)->M.a23 = ref(i); break;

            case KD_R: if (isGeo(tOBJ)) G(tOBJ)->diffuse[0] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->diffuse[0] = ref(i); break;
            case KD_G: if (isGeo(tOBJ)) G(tOBJ)->diffuse[1] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->diffuse[1] = ref(i); break;
            case KD_B: if (isGeo(tOBJ)) G(tOBJ)->diffuse[2] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->diffuse[2] = ref(i); break;
            case KD_A: if (isGeo(tOBJ)) G(tOBJ)->diffuse[3] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->diffuse[3] = ref(i); break;

            case KS_R: if (isGeo(tOBJ)) G(tOBJ)->specular[0] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->specular[0] = ref(i); break;
            case KS_G: if (isGeo(tOBJ)) G(tOBJ)->specular[1] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->specular[1] = ref(i); break;
            case KS_B: if (isGeo(tOBJ)) G(tOBJ)->specular[2] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->specular[2] = ref(i); break;
            case KS_A: if (isGeo(tOBJ)) G(tOBJ)->specular[3] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->specular[3] = ref(i); break;

            case KA_R: if (isGeo(tOBJ)) G(tOBJ)->ambient[0] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->ambient[0] = ref(i); break;
            case KA_G: if (isGeo(tOBJ)) G(tOBJ)->ambient[1] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->ambient[1] = ref(i); break;
            case KA_B: if (isGeo(tOBJ)) G(tOBJ)->ambient[2] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->ambient[2] = ref(i); break;
            case KA_A: if (isGeo(tOBJ)) G(tOBJ)->ambient[3] = ref(i); else if (isLight(tOBJ)) L(tOBJ)->ambient[3] = ref(i); break;

            case POS: if (isCamera(tOBJ) && isCamera(refOBJ)) {
                C(tOBJ)->eye = C(refOBJ)->eye;
                C(tOBJ)->up = C(refOBJ)->up;
                C(tOBJ)->focus = C(refOBJ)->focus;
            }

            case LOOKAT: if (isLight(tOBJ) && isObject(refOBJ)) {
                             Point a(O(refOBJ)->M.a03, O(refOBJ)->M.a13, O(refOBJ)->M.a23); 
                             Point b(L(tOBJ)->M.a03, L(tOBJ)->M.a13, L(tOBJ)->M.a23); 
                             Point c  = a - b; c.normalize();
                             L(tOBJ)->spotDir[0] = c.x;
                             L(tOBJ)->spotDir[1] = c.y;
                             L(tOBJ)->spotDir[2] = c.z;
                         } else if (isCamera(tOBJ) & isObject(refOBJ)) {
                             Point a(O(refOBJ)->M.a03, O(refOBJ)->M.a13, O(refOBJ)->M.a23); 
                             C(tOBJ)->focus = a;
                         } else if (isObject(tOBJ) & isObject(refOBJ)) {
                             Point a(O(refOBJ)->M.a03, O(refOBJ)->M.a13, O(refOBJ)->M.a23); 
                             Point b(O(tOBJ)->M.a03, O(tOBJ)->M.a13, O(tOBJ)->M.a23); 
                             Point c  = a - b; c.normalize();
                             O(tOBJ)->M = Transform::coordinateFrame(Point(0,1,0), c);
                             O(tOBJ)->M.a03 = b.x;
                             O(tOBJ)->M.a13 = b.y;
                             O(tOBJ)->M.a23 = b.z;
                         }
        }
    }
}


/* maybe use variable args (vargs) and also Generic so that you can do crazy refs between different types of objects */
void Scene::register_reference(Generic * ref, int refParam, Generic * targ, int targParam, float freqscalar, float scalar, float offset, int timeShift, unsigned long int start, unsigned long int end) {
    reference_t r = reference_t();
    r.refObject = ref;
    r.paramRef = refParam;
    r.targObject = targ;
    r.paramTarget=targParam;
    r.freqscalar = freqscalar;
    r.scalar = scalar;
    r.offset = offset;
    r.timeShift = timeShift;
    r.start = start;
    r.end = end;
    references.push_back(r);
}

void Scene::register_animation(Object * obj, int param, Channel * chan, float freqscalar, float scalar, float offset, int timeShift, unsigned long int start, unsigned long int end) {
    animation_t a = animation_t();
    a.object = obj;
    a.param = param;
    a.chan = chan;
    a.freqscalar = freqscalar;
    a.scalar = scalar;
    a.offset = offset;
    a.timeShift = timeShift;
    a.start = start;
    a.end = end;
    animations.push_back(a);
}

/* display functions */
void showLight(Generic * o) {if (isObject(o) && !O(o)->parent)O(o)->display(LIGHT_TYPE);}
void showGeometry(Generic * o) {if(isObject(o) && !O(o)->parent)O(o)->display(GEOMETRY_TYPE);}
void Scene::displayObjects() {for_each (allOBJS.begin(), allOBJS.end(), showGeometry);}
void Scene::displayLights() {for_each (allOBJS.begin(), allOBJS.end(), showLight);}


Generic * Scene::getObjectByName(gen_t &list, String sname) {
    gen_t::iterator cursor; 
    for(cursor = list.begin(); cursor != list.end(); cursor++) {
        Generic * o = *cursor;
        String cmp = o->name;
        if (!cmp.compare(sname)) return o;
        //if (o->objs.size() > 0) {
        //    Object * ob = getObjectByName(o->objs, sname);
        //    if (ob) return ob;
        // }
    }
    return NULL;
}

/* if you keep the list normalized, this need not be recursive, nor the above function */
bool Scene::nameExists(gen_t &list, String sname) {
    gen_t::iterator cursor; 
    for(cursor = list.begin(); cursor != list.end(); cursor++) {
        Generic * o = *cursor;
        String cmp = o->name;
        if (!cmp.compare(sname)) return true;
        //if (o->objs.size() > 0) {
        //   bool test = nameExists(o->objs, sname);
        //    if (test) return true;
        // }
    }
    return false;
}

Generic * Scene::getObjectByFile(String filepath) {
    gen_t::iterator csr=allOBJS.begin();
    for(;csr!=allOBJS.end();csr++) {
        if (!(*csr)->filepath.compare(filepath)) {
            return *csr;
        }
    }
    return NULL;
}

inline int screenWidth() {return .3*glutGet(GLUT_SCREEN_WIDTH);}
inline int screenHeight() {return .5*glutGet(GLUT_SCREEN_HEIGHT);}
inline int windowWidth() {return glutGet(GLUT_WINDOW_WIDTH);}
inline int windowHeight() {return glutGet(GLUT_WINDOW_HEIGHT);}

Point Scene::window2scene(int x, int y) {
    GLint viewport[4];
    GLdouble modelview[16], projection[16];
    GLfloat winX, winY, winZ;
    GLdouble posX, posY, posZ;

    glGetDoublev( GL_MODELVIEW_MATRIX, modelview );
    glGetDoublev( GL_PROJECTION_MATRIX, projection );
    glGetIntegerv( GL_VIEWPORT, viewport );

    //Camera * cam = WindowManager::getCamera(x, y);
    //WindowManager::getViewport(viewport, x, y);

    winX = float(x);
    winY = float(viewport[3]) - float(y);
    glReadPixels( x, int(winY), 1, 1, GL_DEPTH_COMPONENT, GL_FLOAT, &winZ );

    gluUnProject( winX, winY, winZ, modelview, projection, viewport, &posX, &posY, &posZ);

    Point planeNormal = Point(0,1,0);
    Point planePos = Point(0,0,0);

    if (ivMODE&EDIT_MODE) {
        if (ivMODE & YAXIS_MODE) planeNormal = Point(1,0,0);
        if(curve) planePos = curve->lastActive;
    }

    Point hit = Point();
    Ray::intersectPlaneNoBounds( Point(posX, posY, posZ), camera->eye, planeNormal, planePos, &hit);
    return hit;
}

void Scene::motion(int x, int y) {

    if (window->current->view == CHANNEL_VIEW) {
        window->current->scopeAmountx -= 10*(x-x_)/float(screenWidth());
        window->current->scopeAmounty -= 10*(y-y_)/float(screenHeight());
        
        //printf("scope amountx %f\n", window->current->scopeAmountx);
        //printf("scope amounty %f\n", window->current->scopeAmountx);
        x_ = x;
        y_ = y;
        glutPostRedisplay();
        return;
    }

    if(btn_==GLUT_LEFT_BUTTON && !toggleRMouse && !toggleMMouse) {
        glutSetCursor(GLUT_CURSOR_CYCLE);

        // DRAGGING POINTS IN EDIT MODE
        if (ivMODE & EDIT_MODE) {
            if (curve) {
                Point a = window2scene(x,y);
                if (ivMODE & ORTHO_MODE) Func::orthoPoint(a);
                curve->moveActivePointTo(a);}
                //if (curve) curve->moveActivePoint(x_-x, 0.0, y_-y);
        }

        if((ivMODE & TRANSLATE_MODE) && camera){
            if (isGeo(selected)) {
                Point camDir = Point(camera->eye.x - camera->focus.x, 0 , camera->eye.z - camera->focus.z);
                G(selected)->move(y-y_, x-x_, camDir);
            } else if (isLight(selected)) {
                Point camDir = Point(camera->eye.x - camera->focus.x, 0 , camera->eye.z - camera->focus.z);
                L(selected)->move(y-y_, x-x_, camDir);
            }
        } else if (ivMODE & ROTATE_MODE) {
            if (isGeo(selected)) {
                G(selected)->rotateObj(y-y_+x-x_, Point(1, 0, 0));
            } else if (isLight(selected)) {
                L(selected)->rotateLight(y-y_+x-x_, Point(1, 0, 0));
            }
        } else if (camera && !camera->locked) {
            camera->tilt( (y_-y)/2.0f );
            camera->pan(x_-x);
        }
    }
    if(btn_==GLUT_MIDDLE_BUTTON || toggleMMouse) {
        glutSetCursor(GLUT_CURSOR_UP_DOWN);
        if (ivMODE & ROTATE_MODE) {
            if (isGeo(selected)) {
                G(selected)->rotateObj(y-y_+x-x_, Point(0, 1, 0));
            } else if (isLight(selected)) {
                L(selected)->rotateLight(y-y_+x-x_, Point(0, 1, 0));
            }
        } else if (camera && !camera->locked) {
            // zoom
            camera->dolly( y_-y );
            camera->dolly(x-x_);

        }
    }
    if(btn_==GLUT_RIGHT_BUTTON || toggleRMouse) {
        glutSetCursor(GLUT_CURSOR_LEFT_RIGHT);
        if(ivMODE & TRANSLATE_MODE){
            if (isGeo(selected)) {
                G(selected)->moveUp(y_-y);
            } else if (isLight(selected)) {
                L(selected)->moveUp(y_-y);
            }
        } else if(ivMODE & ROTATE_MODE) {
            if (isGeo(selected)) {
                G(selected)->rotateObj(y-y_+x-x_, Point(0, 0, 1));
            } else if (isLight(selected)) {
                L(selected)->rotateLight(y-y_+x-x_, Point(0, 0, 1));
            }
        } else if (camera && !camera->locked) {
            camera->pedestal( y_-y );
            camera->truck(x_-x);
        }
    }
    x_ = x;
    y_ = y;
    glutPostRedisplay();
}

void Scene::mouse(int btn, int state, int x, int y) {

    if (state == GLUT_DOWN) {
        camera = WindowManager::getCamera(x,y);

        // CLICKING -- INSERT MODE
        if (ivMODE&INSERT_MODE) {
            if (btn == GLUT_RIGHT_BUTTON) {
                Func::End_INSERT_MODE();
            } else if (btn == GLUT_LEFT_BUTTON) {
                Point a = window2scene(x,y);
                if (ivMODE & ORTHO_MODE) Func::orthoPoint(a);
                if (!curve) addCurve();
                curve->addPoint(a);
            }
            glutPostRedisplay();

            // CLICKING -- EDIT_MODE
        } else if ((ivMODE & EDIT_MODE) && curve) {
            if (btn == GLUT_RIGHT_BUTTON) { 
                Func::End_EDIT_MODE();
            } else if (btn == GLUT_MIDDLE_BUTTON) {
                curve->deleteActivePoint();
            }
            glutPostRedisplay();
        } else if (ivMODE & SELECT_MODE){

            /* select objects */
            Ray ray(x,y);
            Intersection i = Render::getIntersection(ray);
            if (i.geo) setActive(GEN(i.geo));

        }

        if (state_ == M_NONE) {
            state_ = M_DRAG;
            btn_ = btn;
            x_ = x;
            y_ = y;
        }

    } else if (state == GLUT_UP)  {	
        if(SceneCAM) SceneCAM->setDistance();
        state_ = M_NONE;
        if (ivMODE & INSERT_MODE) glutSetCursor(GLUT_CURSOR_INFO);
        else if (ivMODE & EDIT_MODE) glutSetCursor(GLUT_CURSOR_CROSSHAIR);
        else glutSetCursor(GLUT_CURSOR_LEFT_ARROW);
    }
}

void Scene::addCurve() {
    Geo * g = new Geo();
    g->name=name(String("Curve"));
    CV(g) = new Curve();
    Scene::curve = CV(g);
    Scene::add(GEN(g));
}

void Scene::keyboard(unsigned char key, int x, int y) {

    /* command line */
    if (key != 0x1B && key != '\r' && (ivMODE&COMMAND_MODE)) {
        /* delete key or backspace */
        if (key == 0x08 || key == 0x7F) {
            if (Term::buffer.size() > 0) Term::buffer.erase(Term::buffer.end()-1);
            glutPostRedisplay();
            return;
        }
        // append char to the buffer!
        Term::buffer.push_back(key);
        glutPostRedisplay();
        return;
    }

    // INSERT MODE
    if (key == 'i' || key == '1') {
        Func::Begin_INSERT_MODE();
        glutPostRedisplay();
        return;
    } else  if (key == '\r') { /* RETURN_KEY */
        // ENTER RETURN 
        if (ivMODE&COMMAND_MODE) Func::End_COMMAND_MODE();
        else if (ivMODE&EDIT_MODE) Func::End_EDIT_MODE();
        else if (ivMODE&INSERT_MODE) Func::End_INSERT_MODE();
        else Func::Begin_EDIT_MODE();
    }

    String s;
    String text;
    vector<String>emptyArgs=vector<String>();
    switch(key) {
        case 'q': Scene::Exit(); break;
        case ':': Func::Begin_COMMAND_MODE(); break;
        case 'h':   if (camera) {
                        camera->reset();
                        camera->zoomScale = 0.20f;  
                        camera->distance = 16.0f;
                    }
                    window->current->scopeAmountx=1.0f;
                    window->current->scopeAmounty=1.0f;break;
        case 'j': selected = PrevElement( allObjects, selected ); Operations::List(emptyArgs); break;
        case 'k': selected = NextElement( allObjects, selected ); Operations::List(emptyArgs); break;
        case 'l':
                  /* cycle through draing modes */
                  if (drawMODE&NO_INTERP){drawMODE&=~NO_INTERP;drawMODE|=BEZIER_INTERP;}
                  else if (drawMODE&BEZIER_INTERP){drawMODE&=~BEZIER_INTERP;drawMODE|=BSPLINE_INTERP;}
                  else if (drawMODE&BSPLINE_INTERP){drawMODE&=~BSPLINE_INTERP;drawMODE|=NO_INTERP;}
                  break;
        case 0x1B: //escape leaves every mode
                  ivMODE&=~(COMMAND_MODE|SELECT_MODE|TRANSLATE_MODE|ROTATE_MODE|YAXIS_MODE);
                  Term::buffer.clear();
                  break;
        case 'd': if (curve) curve->points.clear(); break;
        case 'o': curSTATE=(curSTATE&ORTHO_GRID)?(curSTATE&~ORTHO_GRID):(curSTATE|ORTHO_GRID); break;
        case 'e': break;        
        case 'c': camera->locked = !camera->locked; break;        
        case '*': Func::Toggle_SELECT_MODE(); break;        
        case 'a': Func::Toggle_LIGHTS_ON(); break;
        case ' ': Func::Toggle_PLAY(); break;
        case 'n': Func::Toggle_LIGHTS_DISP(); break;
        case '+': Func::addPoint();break;
        case '0': curSTATE=DISPLAY_STATE; break;
        case '9': char ss[512]; sprintf(ss, "Capture%05lu.ppm", time); Render::CurrentScreen(String(ss), 0,0,w,h); break;
        case '8': Func::Toggle_ORTHO_MODE(); break;
        case '7': Func::Toggle_SHOW_AXIS(); break;
        case '6': Func::Toggle_SHOW_TERM(); break;
        case '5': Func::Toggle_DISPLAY_LIST(); break;
        case '4': Func::Toggle_SHOW_SELECT(); break;
        case '2': if (SceneCAM) SceneCAM->top();break;
        case 't': Func::Toggle_TEXTURE_ON(); break;
        case 's': Func::Toggle_SMOOTH_SD(); break;
        case 'w': Func::Toggle_WIREFRAME(); break;
        case 'p': Func::Toggle_POINT_DISP(); break;
        case 'm': Func::Toggle_TRANSLATE_MODE(); break;
        case 'r': Func::Toggle_ROTATE_MODE();break;
        case 'y': Func::Toggle_YAXIS_MODE();break;
        case 'u': Func::Undo(); break; 
        case 'v': Func::Redo(); break;
		case '=': Func::Zoomfactor(1); break;
		case '-': Func::Zoomfactor(-1); break;			
        case '`': camera->up = Point(0, 1, 0); break;
        case 'z': toggleRMouse = !toggleRMouse; if(toggleRMouse) toggleMMouse = false; break;
        case 'x':
                  toggleMMouse = !toggleMMouse; if(toggleMMouse) toggleRMouse = false; break; }
                  glutPostRedisplay();
}

void Scene::specialKey(int key, int x, int y) {
    switch(key) {
        case 100: if (isObject(selOBJ)) O(selOBJ)->M.a03 += 1.0; break; // left
        case 101: if (ivMODE&COMMAND_MODE) { Term::goBack(); glutPostRedisplay(); } else { if (isObject(selOBJ)) O(selOBJ)->M.a13 += 1.0; } break; //up
        case 102: if (isObject(selOBJ)) O(selOBJ)->M.a03 -= 1.0; break; //right
        case 103: if (ivMODE&COMMAND_MODE) { Term::goForward(); glutPostRedisplay(); } else { if (isObject(selOBJ)) O(selOBJ)->M.a13 -= 1.0; } break; //down
    }
    glutPostRedisplay();
}

void Scene::reshape(int width, int height){
    /* recording off screen: the frames' size is the recording's, not the window's */
    if (offscreen) return;
    w = width;
    h = height;
    Scene::window->reshape(w, h); 
}

void Scene::init() {

    /* initialize cameras and window */
    Scene::camera = new Camera();
    Scene::window = new WindowManager();
    Scene::addCamera(camera);
    Scene::window->setSize(0,0, w, h);
    Scene::window->setCamera(Scene::camera);

    amount = 5;

    //set up a point light
    glEnable(GL_LIGHTING);

    /* enable hidden-surface removal */
    glEnable(GL_DEPTH_TEST);
    /* normals stay length one under scale, so a scaled object is lit as it should be */
    glEnable(GL_NORMALIZE);
    //glEnable(GL_CULL_FACE);
}

void Scene::toggleLights(bool onOff) {
    if (!onOff) {
        glDisable(GL_LIGHTING);
        return;
    }
    if ( !(curSTATE & POINT_DISP) && !(curSTATE & WIREFRAME) ) {
        glEnable(GL_LIGHTING);
    }
}

void Scene::set2DMode(float x, float y, float w, float h) {
    glDisable(GL_DEPTH_TEST);
    glMatrixMode(GL_PROJECTION); // Select The Projection Matrix
    glPushMatrix();                  // Store The Projection Matrix
    glLoadIdentity();               // Reset The Projection Matrix
    gluOrtho2D(x,w,y,h);
    glMatrixMode(GL_MODELVIEW); // Select The Modelview Matrix
    glPushMatrix();     // Store The Modelview Matrix
    glLoadIdentity();      // Reset The Modelview Matrix
    Scene::toggleLights(false);
}

void Scene::set3DMode() {
    glMatrixMode(GL_PROJECTION);     // Select The Projection Matrix
    glPopMatrix();                 // Restore The Old Projection Matrix
    glMatrixMode(GL_MODELVIEW);    // Select The Modelview Matrix
    glPopMatrix();               // Restore The Old Projection Matrix
    glEnable(GL_DEPTH_TEST);
    Scene::toggleLights(true);
}


void Scene::showScene() {
    if (curSTATE & ORTHO_GRID) Scene::constructionPlane();
    if (curSTATE & SHOW_AXIS) Scene::axis();
    Scene::printCurves();
    Scene::displayObjects();
    glColor3f(1.0,1.0,1.0);
}

//Display
void Scene::display() {
    /* a recording off screen draws in recordIdle; the hidden window draws nothing */
    if (offscreen) return;
    drawFrame();
    if (recordFrames) captureFrame();
    glutSwapBuffers();
    glFlush();
}

/* one off-screen frame of a recording, then the next, while vim3d is idle */
void Scene::recordIdle() {
    Offscreen::bind();
    w = recordW;
    h = recordH;
    Scene::window->reshape(w, h);
    drawFrame();
    glFlush();
    captureFrame();
}

void Scene::drawFrame() {
    // set the background color
    glClearColor(bgcolor[0], bgcolor[1], bgcolor[2], bgcolor[3]);
    /* we must clear the buffer*/
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    Scene::window->display();


    /* display text and terminal */
    if (curSTATE & SHOW_TERM) {
        glViewport(0, 0, w, h);
        set2DMode(0, 0, w, h);
        {
            Scene::printTerminal();
            Scene::printOutput(outbuf_, 0, h-15);
            if (Scene::camera) {
                String c = String("Cam: " + Scene::camera->name);
                Scene::printOutput(c, w-c.length()-100, h-15);
            }
            if (selOBJ) {
                String c = String("select: " + selOBJ->name);
                Scene::printOutput(c, w-c.length()-100, h-45);
            }
            Scene::printChannel();
        }
        set3DMode();
    }
}

/* record <dir> <frames> [<w> <h>]: the scene as it plays, a frame each tick from time 0,
 * written as dir/frame000000.ppm ..., with nothing but the scene drawn; quits when done. */
void Scene::record(String dir, unsigned long int frames, int width, int height) {
    recordDir = dir;
    recordFrames = frames;
    recorded = 0;
    recordW = width;
    recordH = height;
    curSTATE = DISPLAY_STATE;
    time = 0;
    runAt(time);
    animCallbackFunc();
    refCallbackFunc();
    /* off screen when OpenGL can, so the size is not the screen's; VIM3D_RECORD_WINDOW=1 uses the window */
    const char *window = getenv("VIM3D_RECORD_WINDOW");
    if (!(window && *window && strcmp(window, "0")) && Offscreen::open(width, height)) {
        offscreen = true;
        w = width;
        h = height;
        Scene::window->reshape(w, h);
        glutHideWindow();
        glutIdleFunc(recordIdle);
        return;
    }
    glutReshapeWindow(width, height);
    glutPostRedisplay();
}

void Scene::captureFrame() {
    /* the window may not have taken its size yet */
    static int waited = 0;
    if (w != recordW || h != recordH) {
        if (++waited > 200) {
            fprintf(stderr, "record: the window is %dx%d, not the %dx%d asked for: is the screen big enough?\n",
                    w, h, recordW, recordH);
            exit(2);
        }
        glutPostRedisplay();
        return;
    }
    GLubyte * pixels = new GLubyte[3*w*h];
    glPixelStorei(GL_PACK_ALIGNMENT, 1);
    if (offscreen) Offscreen::readFrom();
    else glReadBuffer(GL_BACK);
    glReadPixels(0, 0, w, h, GL_RGB, GL_UNSIGNED_BYTE, pixels);
    String name = TextFormat::format("%s/frame%06lu.%s", recordDir.c_str(), recorded, recordPng ? "png" : "ppm");
    if (recordPng) {
        /* OpenGL's rows run bottom to top; a picture's top to bottom */
        stbi_flip_vertically_on_write(1);
        if (!stbi_write_png(name.c_str(), w, h, 3, pixels, 3*w)) { fprintf(stderr, "record: cannot write %s\n", name.c_str()); exit(1); }
    } else {
        FILE * fd = fopen(name.c_str(), "wb");
        if (!fd) { fprintf(stderr, "record: cannot write %s\n", name.c_str()); exit(1); }
        fprintf(fd, "P6\n%d %d\n255\n", w, h);
        for (int row = h-1; row >= 0; row--) fwrite(pixels + 3*row*w, 1, 3*w, fd);
        fclose(fd);
    }
    delete [] pixels;
    recorded++;
    if (recorded % 30 == 0) { fprintf(stderr, "recorded %lu of %lu\n", recorded, recordFrames); }
    if (recorded >= recordFrames) { fprintf(stderr, "recorded %lu frames\n", recorded); exit(0); }
    time++;
    runAt(time);
    animCallbackFunc();
    refCallbackFunc();
    if (!offscreen) glutPostRedisplay();
}

void Scene::printChannel() {}

void Scene::printOutput(String &buffer, float w, float h) {

    int newLine=0;
    glRasterPos2f(w,h);
    const char *s = buffer.c_str();
    for(unsigned int j=0;j<buffer.size(); j++,s++) {
        if (*s == '\n') {
            newLine+=15;
            glRasterPos2f(w,h-newLine);                 
        } else {
            glutBitmapCharacter(GLUT_BITMAP_8_BY_13,*s);
        }
    }


}

void Scene::printTerminal() {
    glBegin(GL_LINES);
    glVertex2f(0,17);
    glVertex2f(w,17);
    glEnd();

    glColor3f(bgcolor[0], bgcolor[1], bgcolor[2]);

    glBegin(GL_QUADS);
    glVertex2f(0.0f, 0.0f); glVertex2f(w, 0.0f); glVertex2f(w, 17.0f); glVertex2f(0.0f, 17.0f);
    glEnd();
    glColor3f(textcolor[0], textcolor[1], textcolor[2]);
    if (Term::buffer.size() > 0) {
        glRasterPos3f(0,5,0);
        const char *s = Term::buffer.c_str();
        for(unsigned int j=0;j<Term::buffer.size(); j++,s++)
            glutBitmapCharacter(GLUT_BITMAP_8_BY_13,*s);

    }   
}

void Scene::printCurves() {
    Scene::toggleLights(false);
    glColor3f(1.0,1.0,1.0);

    /* emulate this in animation too */
    if (((ivMODE&INSERT_MODE) || (ivMODE&EDIT_MODE)) && curve)  {
        if (drawMODE&NO_INTERP) curve->noInterpolation();
        if (drawMODE&BEZIER_INTERP) {
            curve->Bezier(curve->points.size()+5);
            glColor3f(0.2,0.2,0.2);
            curve->noInterpolation();
            glColor3d(1,1,1);
        }
        if (drawMODE&BSPLINE_INTERP) {
            curve->Bspline(5);
            glColor3f(0.2,0.2,0.2);
            curve->noInterpolation();
            glColor3d(1,1,1);
        }
        curve->printPoints();
        if (ivMODE&EDIT_MODE) curve->EditHandle();
    }

    Scene::toggleLights(true);

}


void Scene::constructionPlane() {

    toggleLights(false);
    glLineWidth(1.0) ;
    glColor3f(gridcolor[0], gridcolor[1], gridcolor[2]);
    glBegin(GL_LINES);
    /* lines fall on multiples of the step, where Func::orthoPoint snaps */
    for (int i=-(gridSize/gridStep)*gridStep;i<=gridSize;i+=gridStep) {
        glVertex3f(-gridSize,0,i);
        glVertex3f(gridSize,0,i);
        glVertex3f(i,0,-gridSize);
        glVertex3f(i,0,gridSize);
    }
    glEnd();
    toggleLights(true);
}

/* world axis */
void Scene::axis() {

    Scene::toggleLights(false);
    glLineWidth(3.0);

    glBegin(GL_LINES);
    glColor3f(1.0f,0.0f,0.0f);
    glVertex3f(0.0f,0.0f,0.0f);
    glVertex3f(0.0f,0.0f,gridStep*1.0f);
    glColor3f(0.0f,1.0f,0.0f);
    glVertex3f(0.0f,0.0f,0.0f);
    glVertex3f(0.0f,gridStep*1.0f,0.0f);
    glColor3f(0.0f,0.0f,1.0f);
    glVertex3f(0.0f,0.0f,0.0f);
    glVertex3f(gridStep*1.0f,0.0f,0.0f);
    glEnd();   
    /* label */
    glLineWidth(1.0);
    glColor3f(1.0,1.0,1.0);
    glRasterPos3f(gridStep*1.2f,0.0f,0.0f);
    glutBitmapCharacter(GLUT_BITMAP_8_BY_13,'x');
    glRasterPos3f(0.0f,gridStep*1.2f,0.0f);
    glutBitmapCharacter(GLUT_BITMAP_8_BY_13,'y');
    glRasterPos3f(0.0f,0.0f,gridStep*1.2f);
    glutBitmapCharacter(GLUT_BITMAP_8_BY_13,'z');
    Scene::toggleLights(true);
}

int printExpanded(const char *file);

int Scene::go(int argc, char* argv[]) {

    /* vim3d --commands: the command table, as Markdown (docs/commands.md is made from it) */
    if (argc == 2 && !strcmp(argv[1], "--commands")) {
        Commands::markdown(stdout);
        return 0;
    }

    /* vim3d --commands-json: the same table as JSON (js/packages/threejs/src/command-table.ts is made from it) */
    if (argc == 2 && !strcmp(argv[1], "--commands-json")) {
        Commands::json(stdout);
        return 0;
    }

    /* vim3d --no-window scene: the scene's commands with no window and no OpenGL, for export */
    if (argc == 3 && !strcmp(argv[1], "--no-window")) {
        noGL = true;
        Scene::camera = new Camera();
        Scene::window = new WindowManager();
        Scene::addCamera(camera);
        Scene::window->setCamera(Scene::camera);
        FILE * fd = fopen(argv[2], "r");
        if (!fd) { fprintf(stderr, "%s: no such scene\n", argv[2]); return 2; }
        fclose(fd);
        loadScene(argv[2]);
        if (Check::on) { Check::file = argv[2]; Check::stopIfProblems(NULL); }
        exit(0);
    }

    /* vim3d --expand scene: the lines that run, once include, repeat and define are expanded; nothing runs */
    if (argc == 3 && !strcmp(argv[1], "--expand")) return printExpanded(argv[2]);
    if (argc == 2 && !strcmp(argv[1], "--expand")) { fprintf(stderr, "vim3d --expand <scene>\n"); return 2; }

    /* vim3d --check scene: every line checked, nothing drawn, no window */
    if (argc == 3 && !strcmp(argv[1], "--check")) {
        Check::on = Check::dry = true;
        noGL = true;
        Scene::camera = new Camera();
        Scene::window = new WindowManager();
        Scene::addCamera(camera);
        Scene::window->setCamera(Scene::camera);
        FILE * fd = fopen(argv[2], "r");
        if (!fd) { fprintf(stderr, "%s: no such scene\n", argv[2]); return 2; }
        fclose(fd);
        loadScene(argv[2]);
        Check::file = argv[2];
        Check::stopIfProblems(NULL);
        printf("%s: fine\n", argv[2]);
        exit(0);
    }
    if (argc == 2 && !strcmp(argv[1], "--check")) { fprintf(stderr, "vim3d --check <scene>\n"); return 2; }

    glutInit(&argc, argv);
    glutInitDisplayMode(GLUT_DOUBLE | GLUT_RGBA | GLUT_DEPTH);
    glutInitWindowPosition(20,20);
    glutCreateWindow("vim3D");
    init();

    if (argc == 2) {
        printf("loading %s...\n",*(argv+1));
        loadScene(argv[1]);
    } else
        loadScene((char *) "scene1");
    /* a strict scene with problems stops before anything is drawn */
    if (Check::on) Check::stopIfProblems("drawing");

    glutDisplayFunc(display);
    glutSpecialFunc(specialKey);
    timerFunc(0);
    glutKeyboardFunc(keyboard);
    glutMouseFunc(mouse);
    glutMotionFunc(motion);
    glutPassiveMotionFunc(passiveMotion);
    glutReshapeFunc(reshape);
    if (recordFrames && !offscreen) glutReshapeWindow(recordW, recordH);
    else if (!recordFrames) glutReshapeWindow(640, 480);
    //glutReshapeWindow(screenWidth(), screenHeight());
    editing = true;
    glutMainLoop();
    return 0;
}

void Scene::add(Generic * o) {
    if (isLight(o)) addLight(L(o));
    else if (isCamera(o)) addCamera(C(o));
    else if (isGeo(o)) addGeo(G(o));
    else if (isPoly(o)) addPoly(PL(o));
    else if (isTexture(o)) addTexture(T(o));
    else if (isChannel(o)) addChannel(CH(o));
}

void Scene::addGeo(Geo * g) { allObjects.push_back(GEN(g));setActive(GEN(g));}
void Scene::addPoly(Poly * p) { allObjects.push_back(GEN(p));setActive(GEN(p));}
void Scene::addTexture(Texture * t) { allObjects.push_back(GEN(t));}
void Scene::addLight(Light * l) {  allObjects.push_back(GEN(l));setActive(GEN(l));}
void Scene::addCamera(Camera * c) { allObjects.push_back(GEN(c));setActive(GEN(c));}
void Scene::addChannel(Channel * c) { allObjects.push_back(GEN(c));setActive(GEN(c));}

/* Reading a scene is two passes. Expansion reads the file and everything it includes, unrolls each
 * repeat, and gives a flat list of lines, each with the file and line it came from. Then the lines run,
 * one by one, in order. Messages say the file and line a command was written on, even inside a repeat
 * or an included file. */
namespace {

struct SceneLine {
    String text;
    String file;
    int number;
};

/* a file's lines, and whether its first line says `vim3d 2` */
bool readLines(const String &file, vector<SceneLine> &lines, int &version, unsigned int &from) {
    std::ifstream fd(file.c_str(), std::ios::binary);
    if (!fd) return false;
    String text;
    for (int number = 1; std::getline(fd, text); number++) {
        String::size_type nul = text.find('\0');
        if (nul != String::npos) text.resize(nul);
        else if (!fd.eof()) text += '\n';
        SceneLine one = {text, file, number};
        lines.push_back(one);
    }
    if (fd.bad()) return false;
    /* an optional first line, 'vim3d 2', says the file is version 2: include and repeat */
    version = 1;
    from = 0;
    for (unsigned int i = 0; i < lines.size(); i++) {
        vector<String> w = Commands::words(lines[i].text);
        if (w.empty()) continue;
        if (w[0] == "vim3d") {
            if (w.size() == 2 && (w[1] == "1" || w[1] == "2")) version = atoi(w[1].c_str());
            else if (Check::on) {
                Check::file = file;
                Check::line = lines[i].number;
                Check::report(String("this Vim3D reads 'vim3d 1' and 'vim3d 2'"));
            }
            from = i + 1;
        }
        break;
    }
    return true;
}

String folderOf(const String &path) {
    String::size_type slash = path.find_last_of('/');
    return slash == String::npos ? String() : path.substr(0, slash + 1);
}

void problem(const SceneLine &at, const String &message) {
    if (!Check::on) return;
    Check::file = at.file;
    Check::line = at.number;
    Check::report(message);
}

int depth = 0;

/* define NAME PARAM ... / end: a command made of other lines, by putting its arguments in for $PARAM */
struct Define {
    vector<String> params;
    vector<SceneLine> body;
};
map<String, Define> defines;
/* the defines being expanded now, innermost last, to catch one that calls itself */
vector<String> calling;

bool reserved(const String &name) {
    return Commands::find(name) || name == "include" || name == "repeat" || name == "define" || name == "vim3d";
}

bool plainName(const String &name) {
    if (name.empty()) return false;
    for (unsigned int i = 0; i < name.size(); i++) {
        char c = name[i];
        if (!(isalnum((unsigned char) c) || c == '_')) return false;
    }
    return true;
}

/* the end that closes the block opened at `at`: begin, repeat and define open, end closes */
unsigned int closing(const vector<SceneLine> &lines, unsigned int at, unsigned int to) {
    int open = 1;
    unsigned int close = at + 1;
    for (; close < to; close++) {
        vector<String> cw = Commands::words(lines[close].text);
        String word = cw.empty() ? String() : cw[0];
        if (word == "repeat" || word == "begin" || word == "define") open++;
        else if (word == "end" && --open == 0) break;
    }
    return close;
}

/* Spec 2 (docs/SPEC-2.md) is a different language, read by @vim3d/core. A line written in it is an
 * error here, in every mode, so a Spec 2 scene stops instead of running half of it. */
const char *spec2Tail = " is Spec 2; this vim3d reads Spec 1: run Spec 2 scenes with @vim3d/core";

bool isPathInteger(const String &word) {
    const char *start = word.c_str();
    char *end = NULL;
    strtol(start, &end, 10);
    return end != start && *end == '\0';
}
/* what in a line is Spec 2, or nothing */
String spec2(const vector<String> &w, const vector<bool> &quoted) {
    unsigned int first = w.size() >= 3 && w[0] == "at" ? 2 : 0;
    if (first >= w.size()) return String();
    const Command *found = Commands::find(w[first]);
    String command = found ? String(found->name) : w[first];
    if (command == "expr") return String("expr (an expression)");
    if (command == "parent") return String("parent");
    if (command == "import") return String("import");
    if (command == "camera" && first + 1 < w.size() && w[first + 1] == "follow")
        return String("camera follow");
    if (command == "add" && first + 1 < w.size()) {
        const String &kind = w[first + 1];
        if (kind == "null" || kind == "gable" || kind == "hip" || kind == "baywindow")
            return String("add ") + kind;
    }
    if (command == "load" && first + 2 < w.size() && w[first + 1] == "channel") {
        const String &path = w[first + 2];
        if (path.size() >= 5 && path.compare(path.size() - 5, 5, ".json") == 0)
            return String("load channel ") + path + " (a JSON channel)";
    }
    /* file names are read as they are */
    static const char *files[] = {"file", "load", "texture", "record", "export", "save", "write", "normalmap", NULL};
    for (int f = 0; files[f]; f++) if (command == files[f]) return String();
    vector<String> kinds;
    for (unsigned int k = first + 1; k < w.size(); k++) {
        if (quoted[k] || (command == "s" && k == first + 1)) continue;
        if (Commands::spec2Operand(w[k]).empty()) continue;
        if (kinds.empty())
            kinds = Commands::operandKinds(found, vector<String>(w.begin() + first + 1, w.end()));
        String word = Commands::spec2Operand(w[k], kinds[k - first - 1]);
        if (!word.empty()) return word;
    }
    if (command == "path") {
        if (first + 6 < w.size() && !isPathInteger(w[first + 6]))
            return String("path (a non-integer frequency or position expression)");
        if (first + 7 < w.size() && !isPathInteger(w[first + 7]))
            return String("path (a non-integer shift)");
    }
    return String();
}

void expand(const vector<SceneLine> &lines, unsigned int from, unsigned int to, int version, const String &index,
            vector<SceneLine> &out);

/* one file, expanded */
void expandFile(const String &file, const SceneLine *from, vector<SceneLine> &out) {
    vector<SceneLine> lines;
    int version;
    unsigned int first;
    if (!readLines(file, lines, version, first)) {
        if (from) problem(*from, String("include: no file '") + file + "'");
        return;
    }
    expand(lines, first, lines.size(), version, String(), out);
}

void expand(const vector<SceneLine> &lines, unsigned int from, unsigned int to, int version, const String &index,
            vector<SceneLine> &out) {
    for (unsigned int at = from; at < to; at++) {
        SceneLine line = lines[at];
        /* $i is the count of the repeat the line is in, from 0 */
        if (index.size()) {
            String::size_type found;
            while ((found = line.text.find("$i")) != String::npos) line.text.replace(found, 2, index);
        }
        vector<bool> quoted;
        vector<String> w = Commands::words(line.text, &quoted);
        String first = w.empty() ? String() : w[0];
        if (version >= 2 && first == "include") {
            if (w.size() != 2) { problem(line, String("include <file>")); continue; }
            if (depth > 16) { problem(line, String("include: more than 16 deep; does a file include itself?")); continue; }
            String path = w[1][0] == '/' ? w[1] : folderOf(line.file) + w[1];
            depth++;
            expandFile(path, &line, out);
            depth--;
            continue;
        }
        if (version >= 2 && first == "repeat") {
            char *end = NULL;
            const char *arg = w.size() == 2 ? w[1].c_str() : "";
            errno = 0;
            long times = strtol(arg, &end, 10);
            if (w.size() != 2 || end == arg || *end || errno == ERANGE || times < 0) {
                problem(line, String("repeat <times>, then lines, then end"));
                times = 0;
            }
            unsigned int body = at + 1, close = closing(lines, at, to);
            if (close >= to) problem(line, String("repeat with no end"));
            for (long i = 0; body < close && i < times; i++) {
                char counted[32];
                snprintf(counted, sizeof(counted), "%ld", i);
                expand(lines, body, close, version, String(counted), out);
            }
            at = close < to ? close : to;
            continue;
        }
        if (version >= 2 && first == "define") {
            unsigned int close = closing(lines, at, to);
            if (close >= to) problem(line, String("define with no end"));
            if (w.size() < 2) problem(line, String("define <name> [<param> ...], then lines, then end"));
            else if (reserved(w[1])) problem(line, String("define: '") + w[1] + "' is a command already");
            else if (defines.count(w[1])) problem(line, String("define: '") + w[1] + "' is defined already");
            else if (!plainName(w[1])) problem(line, String("define: '") + w[1] + "' is not a plain name (letters, digits, _)");
            else {
                Define made;
                bool fine = true;
                for (unsigned int k = 2; k < w.size(); k++) {
                    if (!plainName(w[k])) { problem(line, String("define: '") + w[k] + "' is not a plain name"); fine = false; }
                    for (unsigned int j = 0; j < made.params.size(); j++)
                        if (made.params[j] == w[k]) { problem(line, String("define: '") + w[k] + "' is named twice"); fine = false; }
                    made.params.push_back(w[k]);
                }
                for (unsigned int b = at + 1; b < close && b < to; b++) made.body.push_back(lines[b]);
                if (fine && close < to) defines[w[1]] = made;
            }
            at = close < to ? close : to;
            continue;
        }
        if (!first.empty() && defines.count(first)) {
            const Define &d = defines[first];
            if (w.size() - 1 != d.params.size()) {
                char told[64];
                snprintf(told, sizeof(told), "%u", (unsigned int) d.params.size());
                problem(line, first + String(" takes ") + told + " argument" + (d.params.size() == 1 ? "" : "s"));
                continue;
            }
            for (unsigned int k = 0; k < calling.size(); k++) {
                if (calling[k] == first) {
                    String chain;
                    for (unsigned int j = k; j < calling.size(); j++) chain += calling[j] + " -> ";
                    problem(line, String("define ") + first + " calls itself: " + chain + first);
                    goto next;
                }
            }
            {
                /* the body, with each $PARAM put in: the longest names first, so $XX is not $X then X */
                vector<unsigned int> order;
                for (unsigned int k = 0; k < d.params.size(); k++) order.push_back(k);
                for (unsigned int a = 0; a < order.size(); a++)
                    for (unsigned int b = a + 1; b < order.size(); b++)
                        if (d.params[order[b]].size() > d.params[order[a]].size()) std::swap(order[a], order[b]);
                vector<SceneLine> body = d.body;
                for (unsigned int b = 0; b < body.size(); b++) {
                    for (unsigned int k = 0; k < order.size(); k++) {
                        String from = String("$") + d.params[order[k]];
                        String to_ = w[order[k] + 1];
                        if (to_.find(' ') != String::npos) to_ = String("\"") + to_ + "\"";
                        String::size_type found, start = 0;
                        while ((found = body[b].text.find(from, start)) != String::npos) {
                            body[b].text.replace(found, from.size(), to_);
                            start = found + to_.size();
                        }
                    }
                }
                calling.push_back(first);
                expand(body, 0, body.size(), version, String(), out);
                calling.pop_back();
            }
            next:
            continue;
        }
        if (first == "include" || first == "repeat" || first == "define") {
            problem(line, first + String(" is version 2: put 'vim3d 2' as the file's first line"));
            continue;
        }
        if (first == "vim3d") {
            problem(line, String("the version line ('vim3d 2') comes first in a file"));
            continue;
        }
        String newer = spec2(w, quoted);
        if (!newer.empty()) {
            Check::spec2++;
            Check::file = line.file;
            Check::line = line.number;
            Check::report(newer + spec2Tail);
            continue;
        }
        out.push_back(line);
    }
}

}  // namespace

/* each line that would run: FILE:LINE, then its words, all separated by tabs */
int printExpanded(const char *file) {
    struct stat held;
    FILE * fd = stat(file, &held) == 0 && S_ISREG(held.st_mode) ? fopen(file, "r") : NULL;
    if (!fd) { fprintf(stderr, "%s: no such scene\n", file); return 2; }
    fclose(fd);
    Check::on = Check::dry = true;
    vector<SceneLine> lines;
    expandFile(String(file), NULL, lines);
    for (unsigned int i = 0; i < lines.size(); i++) {
        vector<String> w = Commands::words(lines[i].text);
        if (w.empty()) continue;
        printf("%s:%d", lines[i].file.c_str(), lines[i].number);
        for (unsigned int k = 0; k < w.size(); k++) printf("\t%s", w[k].c_str());
        printf("\n");
    }
    return Check::problems ? 2 : 0;
}

void Scene::loadScene(String filename) {
    String wasFile = Check::file;
    int wasLine = Check::line;
    FILE * fd = fopen(filename.c_str(), "r");
    if (!fd) {
        if (Check::on) Check::report(String("no scene '") + filename + "'");
        return;
    }
    fclose(fd);

    /* expand, then run */
    vector<SceneLine> lines;
    int spec2Before = Check::spec2;
    expandFile(filename, NULL, lines);
    /* a Spec 2 scene, or one it loads, runs nothing: outside --check, vim3d stops here with exit 2 */
    if (Check::spec2 > spec2Before && !Check::dry) {
        /* from the window, what was on screen is kept in dump, as on a normal exit */
        if (editing) dumpScene("dump");
        Check::file = filename;
        Check::stopIfProblems(NULL);
    }
    for (unsigned int i = 0; i < lines.size(); i++) {
        Check::file = lines[i].file;
        Check::line = lines[i].number;
        String text = lines[i].text;
        Term::parse(text, false);
    }
    if (Check::on && (ivMODE & BEGIN_MODE)) Check::unclosedBegin();
    Check::file = wasFile;
    Check::line = wasLine;

    char s[512];
    FILE * history = fopen(String(".history").c_str(), "r");
    if (history) {
        while((fgets(s, 512, history)) != NULL) {
            const char * t = s;
            while(*t=='\r'||*t=='\t'||*t=='\n'||*t=='\v'||*t==':') {t++;if(*t=='\0')break;}
            String str = String(t);
            Term::lines.push_back(str);
        }
        fclose(history);
    }
}

bool Scene::dumpScene(const String &filename) {
    if (allObjects.size() <= 0) {
        printf("no objects\n");
        return false;
    }
    FILE * fd = fopen(filename.c_str(), "w");
    if (!fd) return false;

    fputs("#created by Dan Lynch\n", fd);
    gen_t::iterator cursor; 
    for(cursor = allObjects.begin(); cursor < allObjects.end(); cursor++) {
        Generic * o = *cursor;
        if (isLight(o)) {
            fprintf(fd, "%s\n", Utils::LightProperties(L(o)).c_str());
        } else if (isGeo(o)) {
            fprintf(fd, "%s\n", Utils::GeoProperties(G(o)).c_str());
        } else if (isCamera(o)) {
            fprintf(fd, "%s\n", Utils::CamProperties(C(o)).c_str());
        } else if (isChannel(o)) {
            if (o->filepath.empty()) {
                fputs("add channel\n", fd);
                if (!CH(o)->points.empty()) {
                    fputs("channel samples", fd);
                    for (const Point &point : CH(o)->points)
                        fprintf(fd, " %.9g %.9g %.9g", point.x, point.y, point.z);
                    fputc('\n', fd);
                }
            } else {
                fprintf(fd, "load channel %s\n", Commands::quoteWord(o->filepath).c_str());
            }
            fprintf(fd, "name %s\n", Commands::quoteWord(o->name).c_str());
        } else if (isPoly(o)) {
            // write out OBJs!
        }
    }

    if (animations.size() > 0) {
        fprintf(fd, "\n#animations\n");
        vector<animation_t>::iterator csr = animations.begin();
        for(; csr!= animations.end(); csr++) {
            animation_t a = *csr;
            if (!a.object || !a.chan) continue;
            fprintf(fd, "register %s %s %s %f %f %f %d %lu %lu\n",
                    Commands::quoteWord(a.object->name).c_str(),
                    (Utils::Param(a.param)).c_str(),
                    Commands::quoteWord(a.chan->name).c_str(),
                    a.freqscalar, a.scalar, a.offset, a.timeShift, a.start, a.end); 
        }
    }

    if (references.size() > 0) {
        fprintf(fd, "\n#references\n");
        vector<reference_t>::iterator csr = references.begin();
        for(; csr!= references.end(); csr++) {
            reference_t a = *csr;
            if (!a.refObject || !a.targObject) continue;
            if (isGeo(a.targObject) && G(a.targObject)->inst) continue;
            fprintf(fd, "reference %s %s %s %s %d %f %f %d %lu %lu\n",
                    Commands::quoteWord(a.refObject->name).c_str(),
                    (Utils::Param(a.paramRef)).c_str(),
                    Commands::quoteWord(a.targObject->name).c_str(),
                    (Utils::Param(a.paramTarget)).c_str(),
                    a.freqscalar,a.scalar, a.offset, a.timeShift, a.start, a.end); 
        }
    }
    bool complete = !ferror(fd);
    return fclose(fd) == 0 && complete;
}

void deleteObj (Generic * o) { delete o; }
void Scene::Exit() {
    printf("exiting...\n");
    dumpScene("dump");

    for_each (allObjects.begin(), allObjects.end(), deleteObj);
    delete window;
    exit(0);
}

void Scene::setActive(Generic * obj) {
    if (selOBJ != NULL) selOBJ->active=false;
    obj->active = true;
    selOBJ = obj;
}
