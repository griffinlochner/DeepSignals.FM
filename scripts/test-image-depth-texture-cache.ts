import assert from "node:assert/strict";
import * as THREE from "three";
import {
  createImageDepthTextureCache,
} from "../src/themes/image-depth/imageDepthTextureCache";
import type { ImageDepthAsset } from "../src/themes/image-depth/types";

const asset: ImageDepthAsset = {
  id: "fixture",
  name: "Fixture",
  colorImageUrl: "/fixture-color.webp",
  depthMapUrl: "/fixture-depth.png",
};

{
  const loadedTextures = new Map<string, THREE.Texture>();
  const loadedUrls: string[] = [];
  const cache = createImageDepthTextureCache(async (url) => {
    loadedUrls.push(url);
    const texture = new THREE.Texture();
    loadedTextures.set(url, texture);
    return texture;
  });

  const [preloaded, pair] = await Promise.all([
    cache.preloadImageDepthTextures(asset),
    cache.getImageDepthTexturePair(asset),
  ]);

  assert.equal(preloaded, undefined);
  assert.deepEqual(loadedUrls, [asset.colorImageUrl, asset.depthMapUrl]);
  assert.equal(pair.colorTexture, loadedTextures.get(asset.colorImageUrl));
  assert.equal(pair.depthTexture, loadedTextures.get(asset.depthMapUrl));
  assert.equal(pair.colorTexture.colorSpace, THREE.SRGBColorSpace);
  assert.equal(pair.colorTexture.generateMipmaps, false);
  assert.equal(pair.depthTexture.generateMipmaps, false);
}

{
  const failure = new Error("depth texture unavailable");
  let shouldFail = true;
  const loadedTextures: THREE.Texture[] = [];
  const calls: string[] = [];
  const cache = createImageDepthTextureCache(async (url) => {
    calls.push(url);
    if (url === asset.depthMapUrl && shouldFail) {
      shouldFail = false;
      throw failure;
    }

    const texture = new THREE.Texture();
    texture.addEventListener("dispose", () => {
      disposedTextureCount += 1;
    });
    loadedTextures.push(texture);
    return texture;
  });

  let disposedTextureCount = 0;
  const pendingPreload = cache.preloadImageDepthTextures(asset);
  const pendingSceneLoad = cache.getImageDepthTexturePair(asset);

  await assert.rejects(pendingPreload, (error) => error === failure);
  await assert.rejects(pendingSceneLoad, (error) => error === failure);
  assert.equal(disposedTextureCount, 1);
  assert.equal(calls.length, 2);

  const retry = await cache.getImageDepthTexturePair(asset);
  assert.equal(calls.length, 4);
  assert.notEqual(retry.colorTexture, loadedTextures[0]);
  assert.notEqual(retry.depthTexture, loadedTextures[0]);
  assert.equal(retry.colorTexture, loadedTextures[1]);
  assert.equal(retry.depthTexture, loadedTextures[2]);
}
