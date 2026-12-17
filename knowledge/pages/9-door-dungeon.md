---
title: 9 Door Dungeon
section: 9-door-dungeon
url: https://jontabiendo.github.io/9DoorDungeon-Play/
repo: 9DoorDungeon
---
9 Door Dungeon is a 2D platform fighting game Jonathan created as a solo developer for the 9-day game jam hosted by Buffalo Game Space. As the only developer he owned the whole game: designing, planning and building it. He used Phaser, a JavaScript game engine for the browser, for the first time, and learned a lot by researching docs and the issues and solutions other developers ran into.

The original game's 2D assets came from CraftPix.com, its backgrounds and splash art were made with Leonardo.ai, and its music came from EpidemicSound.com.

When he came back to add the remaining doors, he audited the jam code and found the shortcuts had stacked up: a robot fight frozen on its first frame, a samurai fight with no hit detection, event listeners piling up every frame (about 60 shots per second of holding the shoot key), cooldowns tied to the monitor's refresh rate, upgrades saved under one key and read under another, a separate copied scene file for every fight, and a 27 MB build that was mostly audio.

Rather than patch each bug, he rebuilt the game from scratch in Phaser 4 with Vite, designed so those problems can't come back. The rebuild has four layers (scenes, game systems, shared core services and content data), and code only calls down a layer. Gameplay runs on a fixed 60-tick clock so it behaves the same on any monitor. One data-driven fight scene and one shared enemy AI run all 9 enemies and 9 power-ups. Only the scene director changes scenes, only the save store touches saved data, and the event bus removes a scene's listeners when it closes. Inputs are buffered for about 100 ms. The fight logic is plain JavaScript separate from Phaser, covered by more than 200 automated tests, with a seeded random number generator for replaying runs. Original chiptune music generated in code cut the audio from about 19 MB to about 1 MB. Every update to the main branch builds and publishes the game automatically, and the newest version is playable in the browser at the link above. The original game-jam code is in the public 9DoorDungeon repository; the rebuild's source is private and only the built game is public.
