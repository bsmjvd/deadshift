# Development skills

## Discovery and installation

During project setup we checked the local catalog and [skills.sh](https://skills.sh/), starting with [Matt Pocock’s repository at 61703f8](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills). We read the requested Matt Pocock skills before selection, checked author and install activity, and reviewed the extra files in the two selected packages. We searched the twelve game development topics with the skills.sh search API. Search results alone do not establish installation.

| Skill and source | Status | Use in this project |
| --- | --- | --- |
| `find-skills` in `~/.agents/skills` | Preinstalled | Checked leaderboard and CLI results including `npx skills find codebase-design --owner mattpocock`. |
| `skill-installer` in `$CODEX_HOME/skills/.system` | Preinstalled | Installed two skills using its GitHub downloader and a pinned revision. Verified all six installed files against the upstream Git blob hashes. |
| [codebase-design](https://skills.sh/mattpocock/skills/codebase-design) | Installed | Use small public interfaces that hide simulation details. Test movement, damage and rewards through their observable results. |
| [research](https://skills.sh/mattpocock/skills/research) | Installed | Keep technical findings and primary source links together in the architecture notes. |
| Matt Pocock · grill-me / grilling | Skipped | Interactive design interviews require repeated approvals. The brief supplies the design and authorizes documented assumptions. |
| Matt Pocock · prototype | Skipped | The throwaway branch workflow omits tests. The first playable build needs to support later milestones and browser checks. |
| Matt Pocock · diagnosing-bugs | Skipped | A structured regression workflow overlaps the local `systematic-debugging` skill. Use reproducible browser scenarios and frame measurements for regressions. |
| Matt Pocock · code-review | Skipped | Assumes a configured issue tracker and separate standards and spec reviewers. Here the lead reviews each staged change directly against `ZOMBIE_PROMPT.md`. |

The new skills live in the developer’s Codex skill directory and are available on the next turn. Neither the game nor the asset pipeline depends on the skill installation.

## Game development search

The 3D Asset Server, 3D Valley and Free 3D Assets / Asset Gate MCP servers were unavailable in this workspace. The first sourced texture, Asphalt 02, was acquired directly through the [Poly Haven API](https://polyhaven.com/our-api).

The following table records available guidance and selection decisions. A preinstalled skill is a resource for the listed work. Its presence does not imply that every instruction ran.

| Area | Candidate and source | Status and decision |
| --- | --- | --- |
| Three.js, WebGL, WebGPU and shaders | `threejs-materials` and `threejs-shaders` in `$CODEX_HOME/skills` | Preinstalled. Cover shared materials, GLSL and WebGPU alternatives. Check current APIs in the [Three.js documentation](https://threejs.org/docs/). |
| Rendering and loading | [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills) · threejs-fundamentals, threejs-animation, threejs-loaders | Skipped. These overlap library documentation and the local rendering guides. Measure draw calls, instancing and culling in the game itself. |
| Browser games | majidmanzarpour/threejs-game-skills · threejs-aaa-graphics-builder | Skipped. Graphics-oriented scope adds little to the first playable milestone. Use [MDN Pointer Lock](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API) and direct Three.js rendering. |
| Modeling, skeletons and clips | blender-agent-skills 2.1.1 · blender-core, blender-character-rigging, blender-animation in `~/.agents/skills` | Preinstalled. Useful for headless scripting, weight checks and animation authoring. Verify version-sensitive examples with [Blender’s Python reference](https://docs.blender.org/api/), since the core guide targets Blender 5.x. |
| GLB export and optimization | blender-agent-skills · blender-export-pipelines in `~/.agents/skills` and gamedev-skills/awesome-gamedev-agent-skills · threejs-gltf-loading | Export guide preinstalled. Loading guide skipped. Use the export checklist for scale and clip validation and [glTF Transform CLI](https://gltf-transform.dev/cli) for compression. |
| Enemy AI and navigation | el4cteo/roblox-skills · roblox-npc-ai and scenario-labs/skills · scenario-godot-gameplay | Skipped. Both depend on other engines. Validate route finding, collision and line of sight on the actual city geometry. |
| FPS weapons | shipshitgames/skills · fps-arena and walangstudio/gd-skills · fps-template | Skipped. Sparse adoption and uncertain stack fit. Use [Three.js raycasting](https://threejs.org/docs/#Raycaster) and gameplay tests covering hit regions, recoil and ammunition. |
| Physics | github/awesome-copilot · game-engine | Skipped. Broad engine guidance. Compare direct kinematic collision rules with the [Rapier character controller](https://rapier.rs/docs/user_guides/javascript/character_controller/). |
| Performance | addyosmani/agent-skills · performance-optimization | Skipped. A browser game needs sustained frame timing and population stress tests. Use the [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) and benchmark the running game. |
| Browser tests | [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli) · playwright-cli | Skipped. The [Playwright library](https://playwright.dev/docs/library) supports repeatable scripted input, assertions and captures directly in the project. |
