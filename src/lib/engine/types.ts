import type { DataTexture, DepthTexture, IUniform, Matrix4, Texture, Vector3, Vector4 } from 'three';

/** Uniformes que comparten todos los shaders del mundo. Qué es cada uno: glsl.ts. */
export type Uniforms = {
  uTime: IUniform<number>;
  uWind: IUniform<number>;
  uFog: IUniform<number>;
  uMist: IUniform<number>;
  uCloudSh: IUniform<number>;
  uNight: IUniform<number>;
  uPix: IUniform<number>;
  uCam: IUniform<Vector3>;
  uPlayer: IUniform<Vector3>;
  uSunDir: IUniform<Vector3>;
  uSunCol: IUniform<Vector3>;
  uAmbSky: IUniform<Vector3>;
  uAmbSun: IUniform<Vector3>;
  uAmbGround: IUniform<Vector3>;
  uStage: IUniform<Vector4>;
  uCode: IUniform<Vector4>;
  uCodeGain: IUniform<number>;
  uTrees: IUniform<Vector4[]>;
  uNoise: IUniform<DataTexture>;
  uSky: IUniform<Texture | null>;
  uHeight: IUniform<DataTexture>;
  uField: IUniform<DataTexture>;
  uTint: IUniform<DataTexture>;
  uCodeTex: IUniform<Texture>;
  uReach: IUniform<Vector4>;
  uShadow: IUniform<DepthTexture | null>;
  uShadowMat: IUniform<Matrix4>;
};
