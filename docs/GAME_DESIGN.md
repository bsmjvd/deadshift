# Deadshift

Survive dusk in a cordoned-off city. Keep open lines of retreat, aim for heads and spend kill bounties during short breaks. Ten waves end in a boss fight. Run upgrades reset on death. Best wave, most kills, unlocks and settings stay on this device.

## Controls
WASD moves, mouse looks, Shift sprints, Space jumps, Ctrl crouches, R reloads, 1–8 select weapons, E opens the shop between waves, left click fires, right click aims, Esc pauses. Every key except Esc can be rebound under Controls.

## Run flow
Main menu → Loadout (difficulty and starting weapon) → ten waves with a 14 s break after each. The shop opens with E during a break. Death or clearing wave 10 ends the run and shows waves survived, kills by type, weapons used, duration and best wave.

## Weapons (`src/sim/weapons.ts`)
| Weapon | Damage | RPM | Mag | Reload | Head × | Mode |
|---|---|---|---|---|---|---|
| K9 Pistol | 42 | 345 | 14 | 1.35 s | 2.5 | semi |
| M12 Pump | 23 × 9 | 77 | 7 | 2.3 s | 1.6 | pump |
| AR-6 Carbine | 34 | 620 | 30 | 1.85 s | 2.4 | auto |
| Viper SMG | 24 | 870 | 36 | 1.6 s | 2 | auto |
| R90 Marksman | 155 | 58 | 6 | 2.55 s | 3 | bolt, scoped |
| Bulldog .44 | 78 | 150 | 6 | 2.4 s | 3.4 | semi, heavy kick |
| TR-3 Burst | 40 | 900 | 30 | 2.05 s | 2.6 | 3-round burst |
| Hammer LMG | 31 | 720 | 100 | 4.2 s | 2 | auto, heavy kick |

Pistol, shotgun and carbine are starters. The SMG unlocks as a starter after surviving wave 2, the revolver after wave 3, the sniper after wave 4, the burst rifle after wave 5 and the LMG after wave 7. Any weapon can be bought mid-run. Damage upgrades add 25% per level, up to three levels.

Firing mode is configuration. `burst` sets rounds per trigger pull and `auto` keeps pulling while the button is held. A burst fires at the listed RPM, then holds the trigger for one cycle per round, so the TR-3 tops out at 540 RPM.

## Infected (`src/sim/enemy.ts`)
| Type | HP | Speed | Damage | Role |
|---|---|---|---|---|
| Walker | 87 | 1.57 | 17 | common melee |
| Runner | 102 | 3.85 | 12 | fast flanker, dangerous in groups |
| Tank | 365 | 1.23 | 32 | slow, needs sustained fire |
| Spitter | 145 | 2.04 | 16 | ranged acid at 15 m; crouch under the glob |
| Boss | 2300 | 2.18 | 39 | wave 10, five-glob acid volley; below half HP it roars, summons three runners and charges; $1500 bounty |

Waves add Runners from wave 2, Tanks from 4, Spitters from 5, and the Boss in wave 10. Each wave scales HP, speed and damage. Difficulty (Recruit, Survivor, Nightmare) multiplies HP, speed and damage on top.

## Survival
Health never regenerates. Every third kill drops ammo, armor or a medkit. Armor absorbs damage before health. The shop sells armor, health, reserve refills, weapons and damage upgrades.
