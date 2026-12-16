import { type Pose } from './figure.js';

/**
 * The poses a person can stand, walk or sit in: for each joint, its turn about x, y and z in degrees. The figure
 * faces +z with its left toward +x; less than 0 about x swings a limb that hangs down forward. A joint left out
 * is not turned. The first is the one a person is in unless its kind or the scene says.
 */
export const poses: Readonly<Record<string, Pose>> = {
  idle: { pelvis: [0, 8, -2], torso: [2, -10, 2], head: [-2, 10, -2], shoulderL: [-4, 0, 9], elbowL: [-16, 0, -4], shoulderR: [5, 0, -10], elbowR: [-22, 0, 4], hipL: [-6, 10, 4], kneeL: [8, 0, 0], ankleL: [-2, 0, 0], hipR: [5, -10, -4], kneeR: [4, 0, 0], ankleR: [-9, 0, 0], },
  'sit-ground': { torso: [5, 0, 2], head: [-3, 5, -4], shoulderL: [-22, 0, 12], elbowL: [-43, -12, -14], shoulderR: [-24, 0, -13], elbowR: [-64, 15, 18], hipL: [-89, 47, 3], kneeL: [6, 0, -90], ankleL: [4, -5, 4], hipR: [-82, -48, -3], kneeR: [6, 0, 96], ankleR: [2, 7, -3], },
  jog: { pelvis: [3, 7, 0], torso: [13, -12, 2], head: [-10, 5, 0], shoulderL: [-32, 0, 9], elbowL: [-88, 0, -6], shoulderR: [33, 0, -9], elbowR: [-86, 0, 6], hipL: [26, 0, 4], kneeL: [69, 0, 0], ankleL: [-25, 0, 0], hipR: [-47, 0, -4], kneeR: [28, 0, 0], ankleR: [18, 0, 0], },
  walk: { pelvis: [4, -8, 0], torso: [7, 10, 0], head: [-5, -6, 0], shoulderL: [-22, 0, 8], elbowL: [-24, 0, 0], shoulderR: [18, 0, -8], elbowR: [-18, 0, 0], hipL: [19, 0, 2], kneeL: [14, 0, 0], ankleL: [-12, 0, 0], hipR: [-23, 0, -2], kneeR: [10, 0, 0], ankleR: [10, 0, 0], },
  swagger: { pelvis: [-2, -12, 3], torso: [-3, 14, -3], head: [2, -8, 4], shoulderL: [10, -6, 16], elbowL: [-34, 0, -14], shoulderR: [-8, 6, -10], elbowR: [-26, 0, 6], hipL: [-8, 12, 5], kneeL: [10, 0, 0], ankleL: [-2, 0, 0], hipR: [6, -12, -5], kneeR: [4, 0, 0], ankleR: [-10, 0, 0], },
  wave: { pelvis: [0, -6, 0], torso: [-2, 8, -2], head: [-3, 6, 3], shoulderL: [-132, -8, 26], elbowL: [-26, 0, -12], shoulderR: [6, 0, -11], elbowR: [-22, 0, 0], hipL: [-4, 6, 4], kneeL: [6, 0, 0], ankleL: [-2, 0, 0], hipR: [4, -8, -4], kneeR: [5, 0, 0], ankleR: [-9, 0, 0], },
  stroll: { pelvis: [2, -6, 0], torso: [4, 8, 0], head: [-3, -4, 0], shoulderL: [14, 0, 8], elbowL: [-18, 0, 0], shoulderR: [-26, -8, -8], elbowR: [-66, 0, 8], hipL: [-16, 4, 2], kneeL: [8, 0, 0], ankleL: [6, 0, 0], hipR: [15, -4, -2], kneeR: [14, 0, 0], ankleR: [-10, 0, 0], },
  'carry-board': { pelvis: [0, 12, 0], torso: [2, -10, 2], head: [-2, 12, -2], shoulderL: [-10, 6, 12], elbowL: [-40, 0, -6], shoulderR: [8, 0, -11], elbowR: [-18, 0, 0], hipL: [-6, 10, 4], kneeL: [8, 0, 0], ankleL: [-2, 0, 0], hipR: [6, -12, -4], kneeR: [6, 0, 0], ankleR: [-12, 0, 0], },
  'ride-board': { pelvis: [6, 34, 0], torso: [12, -18, 0], head: [-10, -18, 0], shoulderL: [-18, 12, 34], elbowL: [-24, 0, 0], shoulderR: [14, -10, -32], elbowR: [-28, 0, 0], hipL: [-24, 10, 10], kneeL: [34, 0, 0], ankleL: [-12, 0, 0], hipR: [12, -14, -10], kneeR: [28, 0, 0], ankleR: [-26, 0, 0], },
  sit: { pelvis: [-4, 0, 0], torso: [6, 0, 0], head: [-2, 4, 0], shoulderL: [-18, 0, 8], elbowL: [-54, 0, 0], shoulderR: [-18, 0, -8], elbowR: [-54, 0, 0], hipL: [-86, 4, 3], kneeL: [86, 0, 0], ankleL: [0, 0, 0], hipR: [-86, -4, -3], kneeR: [86, 0, 0], ankleR: [0, 0, 0], },
  'look-up': { pelvis: [0, -10, 0], torso: [-4, 8, -2], head: [-12, 12, -3], shoulderL: [-26, 12, 14], elbowL: [-54, 0, -14], shoulderR: [8, 0, -12], elbowR: [-26, 0, 8], hipL: [-6, 8, 4], kneeL: [6, 0, 0], ankleL: [0, 0, 0], hipR: [6, -10, -4], kneeR: [8, 0, 0], ankleR: [-12, 0, 0], },
};
