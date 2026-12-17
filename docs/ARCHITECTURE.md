# Deadshift engineering notes

Use Node 22.23.4 and npm ci. Vite 8.4.4 supports this [Node line](https://vite.dev/guide/). TypeScript 7.0.2 checks the app before production bundling. Playwright 1.66 drives real Chrome. The lock file pins the resolved tree.

* src/sim owns the 60 Hz world. Player positions are feet, +Y is up, forward is -Z. Use meters and seconds. Clamp catch-up after stalls. Keep hit tests independent of mesh LOD.
* The [Rapier controller](https://rapier.rs/docs/user_guides/javascript/character_controller/) (compat 0.21.0 evaluated) supports slope and stair traversal. Here all streets are level, obstacles static and jumps ballistic. Circle sliding and slab queries let AI and shooting share the layout with no WASM startup or rigid-body synchronization.
* [Three r187 WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) provides WebGL 2. [WebGPU](https://threejs.org/manual/pages/webgpurenderer) would add asynchronous startup and a second shader/testing path. Revisit after profiling. Render directly from simulation snapshots. DOM events and [pointer lock](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API) gate play. Pause on blur, unlock or hidden document.
* Art target is Blender 4.5.18 LTS, [bpy glTF export](https://docs.blender.org/api/current/bpy.ops.export_scene.html) with Y-up, named clips and [glTF Transform CLI](https://gltf-transform.dev/cli) 4.5.1. Validate options in the installed executable. No remote asset services.
Run npm run assets to rebuild. Set BLENDER to the executable outside standard Windows install locations. CLI arguments after -- select one or more bundle names. Run node tools/inventory.mjs to update counts.
