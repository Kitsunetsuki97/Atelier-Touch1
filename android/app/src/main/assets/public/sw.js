/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "8a0f83851a1a08af05e1472ca7e2cb31"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0731e4b9ea4e347f7c29512e81d7fb13"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cfe874227597044c17ce3b84873f095e"
  }, {
    "url": "index.html",
    "revision": "2d7a4b13c455460ca4ada48ccef64498"
  }, {
    "url": "icon.svg",
    "revision": "52eaefce726ba0588eda28ae8261c65f"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "de477a60f26ccca335dfd1e45a0c959f"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-DYObxcoz.js",
    "revision": null
  }, {
    "url": "assets/web-DRBMa0I9.js",
    "revision": null
  }, {
    "url": "assets/web-DL0kEWqm.js",
    "revision": null
  }, {
    "url": "assets/web-ClF10iOH.js",
    "revision": null
  }, {
    "url": "assets/index-CbgJ07OP.css",
    "revision": null
  }, {
    "url": "assets/index-B0Thmb9n.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "de477a60f26ccca335dfd1e45a0c959f"
  }, {
    "url": "icon.svg",
    "revision": "52eaefce726ba0588eda28ae8261c65f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "cfe874227597044c17ce3b84873f095e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0731e4b9ea4e347f7c29512e81d7fb13"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "8a0f83851a1a08af05e1472ca7e2cb31"
  }, {
    "url": "manifest.webmanifest",
    "revision": "99bd6656e9e5f6a68948ac341831d354"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
