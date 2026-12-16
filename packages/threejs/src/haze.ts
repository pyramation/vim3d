import type { WorldSnapshot } from '@vim3d/core';
import { FogExp2, type Material, type Scene } from 'three';

export const hazeOpticalDepth = /* glsl */ `
float hazeOpticalDepth(vec3 start, vec3 end, float density, float height) {
  float column = distance(start, end);
  if (height > 0.0) {
    float span = abs(end.y - start.y) / height;
    float falloff = span < 0.001 ? 1.0 : (1.0 - exp(-span)) / span;
    column *= exp(clamp(-min(start.y, end.y) / height, -40.0, 40.0)) * falloff;
  }
  return density * column;
}
`;

export class Vim3DHaze {
  private readonly fog = new FogExp2(0xffffff, 0);
  private readonly density = { value: 0 };
  private readonly height = { value: 0 };

  apply(scene: Scene, world?: WorldSnapshot): void {
    const haze = world?.haze;
    this.density.value = haze?.density ?? 0;
    this.height.value = haze?.height ?? 0;
    if (haze && haze.density > 0) {
      this.fog.color.setRGB(...haze.color);
      this.fog.density = haze.density;
      scene.fog = this.fog;
    } else if (scene.fog === this.fog) {
      scene.fog = null;
    }
  }

  use<T extends Material>(material: T): T {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.vim3dHazeDensity = this.density;
      shader.uniforms.vim3dHazeHeight = this.height;
      shader.vertexShader = shader.vertexShader
        .replace('#include <fog_pars_vertex>', `#include <fog_pars_vertex>
          #ifdef USE_FOG
            varying vec3 vim3dWorldPosition;
          #endif`)
        .replace('#include <fog_vertex>', `#include <fog_vertex>
          #ifdef USE_FOG
            vim3dWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
          #ifdef USE_FOG
            varying vec3 vim3dWorldPosition;
            uniform float vim3dHazeDensity;
            uniform float vim3dHazeHeight;
            ${hazeOpticalDepth}
          #endif`)
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            if (vim3dHazeDensity > 0.0) {
              float tau = hazeOpticalDepth(cameraPosition, vim3dWorldPosition, vim3dHazeDensity, vim3dHazeHeight);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-tau));
            } else {
              #include <fog_fragment>
            }
          #endif`);
    };
    return material;
  }
}
