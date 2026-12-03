import * as THREE from "three";
import type { ImageDepthAsset } from "./types";

type ImageDepthTexturePair = {
  colorTexture: THREE.Texture;
  depthTexture: THREE.Texture;
};

const textureLoader = new THREE.TextureLoader();

export type ImageDepthTextureLoader = (url: string) => Promise<THREE.Texture>;

function textureCacheKey(asset: ImageDepthAsset) {
  return `${asset.id}|${asset.colorImageUrl}|${asset.depthMapUrl}`;
}

function loadTexture(url: string) {
  return new Promise<THREE.Texture>((resolve, reject) => {
    textureLoader.load(url, resolve, undefined, reject);
  });
}

export function createImageDepthTextureCache(loadTexture: ImageDepthTextureLoader) {
  const texturePairPromises = new Map<string, Promise<ImageDepthTexturePair>>();

  function getOrCreateTexturePairPromise(asset: ImageDepthAsset) {
    const key = textureCacheKey(asset);
    const cached = texturePairPromises.get(key);

    if (cached) {
      return cached;
    }

    const promise = Promise.allSettled([
      loadTexture(asset.colorImageUrl),
      loadTexture(asset.depthMapUrl),
    ])
      .then((results) => {
        if (results[0].status === "rejected" || results[1].status === "rejected") {
          for (const result of results) {
            if (result.status === "fulfilled") {
              result.value.dispose();
            }
          }
          const failedResult =
            results[0].status === "rejected" ? results[0] : results[1];
          if (failedResult.status === "rejected") {
            throw failedResult.reason;
          }
          throw new Error("Image-depth texture load failed");
        }

        const colorTexture = results[0].value;
        const depthTexture = results[1].value;

        colorTexture.colorSpace = THREE.SRGBColorSpace;
        colorTexture.minFilter = THREE.LinearFilter;
        colorTexture.magFilter = THREE.LinearFilter;
        colorTexture.generateMipmaps = false;

        depthTexture.minFilter = THREE.LinearFilter;
        depthTexture.magFilter = THREE.LinearFilter;
        depthTexture.generateMipmaps = false;

        return {
          colorTexture,
          depthTexture,
        };
      })
      .catch((error) => {
        texturePairPromises.delete(key);
        throw error;
      });

    texturePairPromises.set(key, promise);
    return promise;
  }

  return {
    preloadImageDepthTextures(asset: ImageDepthAsset) {
      return getOrCreateTexturePairPromise(asset).then(() => undefined);
    },
    getImageDepthTexturePair(asset: ImageDepthAsset) {
      return getOrCreateTexturePairPromise(asset);
    },
  };
}

const imageDepthTextureCache = createImageDepthTextureCache(loadTexture);

export const preloadImageDepthTextures =
  imageDepthTextureCache.preloadImageDepthTextures;
export const getImageDepthTexturePair =
  imageDepthTextureCache.getImageDepthTexturePair;
