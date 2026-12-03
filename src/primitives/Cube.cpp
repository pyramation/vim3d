#include "Cube.h"

Cube::Cube(){
    geoType = CUBE_GEO;
    p = new Poly();
    Point pt1(0,0,0);
    Point pt2(0,0,10);
    Point pt3(10,0,10);
    Point pt4(10,0,0);
    Point pt5(10,10,0);
    Point pt6(10,10,10);
    Point pt7(0,10,10);
    Point pt8(0,10,0);

    /* each face wound so its normal points out of the cube (three of them pointed in, which drew
       the faces seen from most angles dark) */
    p->addFace(pt1, pt2, pt7, pt8); // x = 0
    p->addFace(pt3, pt4, pt5, pt6); // x = 10
    p->addFace(pt1, pt4, pt3, pt2); // y = 0, the bottom
    p->addFace(pt5, pt8, pt7, pt6); // y = 10, the top
    p->addFace(pt1, pt8, pt5, pt4); // z = 0
    p->addFace(pt2, pt3, pt6, pt7); // z = 10

    p->computeNormals();
    this->addPoly(p); // this adds it to scene
    p->bound();
    this->bound();
}

Cube::~Cube(){}
