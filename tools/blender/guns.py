"""The six modeled viewmodels, in millimetres with the trigger at Y=0, +Y down the barrel,
+Z up and the bore at Z=75. Each function returns (Gun, meta); weapons.py shifts the gun so
the pistol grip centre sits at Y=0, bakes it and poses the arms on it.
meta: grip (y, z) centre of the trigger hand's grasp, sight (Z of the sight line), muzzle (Y),
origins {group: pivot}, support (y, z) where the off hand holds."""
from math import radians, sin, cos, tan, pi
from mathutils import Matrix, Vector
from gunkit import Gun, extrude, plan, section, lathe, box, cyl, move, rotated, cut, union, tris


def grip_profile(yf, ztop, length, depth, rake, swell=2.5, grooves=True, bottom_round=6):
    """Raked pistol grip side profile: front strap (finger grooves) down, back strap (palm swell) up."""
    t = tan(radians(rake))
    front, back = [], []
    n = 9
    for i in range(n + 1):
        s = i / n
        z = ztop - s * length
        y = yf - t * s * length
        bump = swell * sin(pi * s * 3) if grooves and .12 < s < .95 else 0
        front.append((y + max(0, bump) * .8, z))
        palm = 3.5 * sin(pi * min(1, s * 1.3))
        back.append((y - depth - palm, z))
    zb = ztop - length
    yb = yf - t * length
    bottom = [(yb + 1, zb - bottom_round * .5), (yb - depth * .5, zb - bottom_round), (yb - depth - 2, zb - bottom_round * .3)]
    return front + bottom + back[::-1]


def grip_centre(yf, ztop, length, depth, rake):
    t = tan(radians(rake))
    return yf - t * length / 2 - depth / 2 - 2, ztop - length / 2


def rail(g, group, mat, y0, y1, z, width=21, teeth=True, pitch=10):
    g.add(group, box(mat, (0, (y0 + y1) / 2, z + 2.5), (width - 5, y1 - y0, 5), .6))
    g.add(group, extrude(mat, [(y0, z + 4), (y1, z + 4), (y1, z + 7), (y0, z + 7)], -width / 2, width / 2, .8))
    if teeth:
        y = y0 + 4
        while y + 5 < y1:
            g.add(group, box(mat, (0, y + 2.6, z + 8.8), (width - 1, 5.2, 3.6), 0))
            y += pitch


def ring(mat, y0, y1, r_out, r_in, segs=16, x=0, z=75):
    return lathe(mat, [(y0, r_in), (y0, r_out), (y1, r_out), (y1, r_in), (y0, r_in)], segs, x, z, cap=False)


def pins(g, mat, pts, r=2.6, width=26):
    for y, z in pts:
        g.add('frame', cyl(mat, (0, y, z), r, width, 'X', 8))


def stanag(g, y_top, z_top, length=172, curve=22, mat='polymer', depth=62, width=23):
    """Curved 30-round 5.56 magazine (PMAG-like) with a base plate and side ribs."""
    pts_f, pts_b = [], []
    for i in range(7):
        s = i / 6
        dy = curve * s ** 1.6
        z = z_top - s * length
        pts_f.append((y_top + depth + dy + 3 * s, z))
        pts_b.append((y_top + dy - 2 * s, z))
    body = extrude(mat, pts_f + pts_b[::-1], -width / 2, width / 2, 1.6, name='mag')
    yb, zb = y_top + curve, z_top - length
    plate = extrude(mat, [(yb - 5, zb + 1), (yb + depth + 8, zb + 1), (yb + depth + 6, zb - 9), (yb - 3, zb - 10)],
                    -width / 2 - 2, width / 2 + 2, 2.2, name='base')
    g.add('mag', body, plate)
    for x in (-1, 1):
        for k in range(3):
            s = .3 + k * .18
            zz = z_top - s * length
            g.add('mag', box(mat, (x * (width / 2 + .6), y_top + curve * s ** 1.6 + depth * .5, zz), (1.6, depth * .62, 4), .5))


# ---------------------------------------------------------------- AR-6 carbine
def rifle():
    g = Gun('rifle')
    A = 'anod'
    # Lower receiver with magazine well and grip boss.
    lower = extrude(A, [(-75, 58), (112, 58), (118, 46), (116, 4), (110, -2), (46, -2), (40, 22), (8, 26),
                        (-30, 28), (-62, 28), (-75, 40)], -11, 11, 1.6, name='lower')
    well = extrude(A, [(46, 30), (116, 30), (116, 4), (110, -3), (46, -3)], -12.6, 12.6, 1.6)
    cut(well, box(A, (0, 80, 14), (23.5, 66, 40), 0))
    cut(lower, box(A, (0, 80, 20), (23.5, 66, 60), 0))
    g.add('frame', lower, well)
    g.add('frame', extrude(A, [(-30, 12), (44, 12), (46, 18), (42, 26), (36, 16), (-22, 16), (-28, 26)], -5.5, 5.5, 1.2))
    g.add('frame', extrude('steel', [(-3, 30), (3, 30), (5.5, 22), (5, 15), (1.5, 14.5), (2, 22)], -3.2, 3.2, .8))
    # Upper receiver, ejection port, forward assist, brass deflector, flat-top rail.
    upper = extrude(A, [(-75, 57), (114, 57), (114, 90), (108, 93), (-70, 93), (-75, 88)], -12.5, 12.5, 1.8, name='upper')
    cut(upper, box(A, (12, 38, 73), (8, 58, 15), 0))
    g.add('frame', upper)
    g.add('frame', cyl(A, (17, -52, 80), 7, 14, 'X', 12), cyl('steel', (25, -52, 80), 5.5, 4, 'X', 12))
    g.add('frame', extrude(A, [(-20, 60), (2, 60), (2, 90), (-12, 90)], 11, 16, 1.2))
    rail(g, 'frame', A, -72, 112, 93)
    # Buffer tube, castle nut, receiver end plate and an SOPMOD-style stock with rubber pad.
    g.add('frame', lathe(A, [(-268, 0), (-268, 13), (-266, 15), (-78, 15), (-75, 17), (-70, 17)], 16, 0, 70))
    g.add('frame', ring('steel', -84, -76, 18.5, 14, 16, 0, 70))
    stock = extrude('polymer', [(-180, 94), (-325, 100), (-332, 96), (-332, 14), (-322, 8), (-292, 22), (-262, 44),
                                (-215, 50), (-185, 58)], -19, 19, 4, 2, name='stock')
    g.add('frame', stock)
    g.add('frame', box('rubber', (0, -338, 56), (40, 12, 92), 3))
    g.add('frame', extrude('polymer', [(-260, 44), (-220, 40), (-215, 30), (-252, 30)], -6, 6, 2))
    # Free-float M-LOK handguard with top rail and side slots.
    hg = section('polymer', [(114, 0, 72, 46, 44, 14), (395, 0, 72, 46, 44, 14)], 16, 'hg')
    for y in (150, 200, 250, 300, 350):
        for x in (-23, 23):
            cut(hg, box('polymer', (x, y, 72), (8, 32, 7.5), 0))
        cut(hg, box('polymer', (0, y, 50), (7.5, 32, 8), 0))
    g.add('frame', hg)
    rail(g, 'frame', A, 116, 393, 93)
    # Barrel, A2 flash hider.
    g.add('frame', lathe('parker', [(380, 9.5), (470, 9.5), (470, 7.5), (474, 7.5)], 14))
    g.add('frame', lathe('parker', [(474, 10.5), (478, 11), (512, 11), (515, 9.5), (515, 3.5), (505, 3.5)], 14))
    for a in range(0, 360, 72):
        if 200 < a < 340:
            continue
        g.add('frame', move(box('rubber', (0, 497, 75 + 10.6), (2.4, 22, 2), 0),
                            Matrix.Translation((0, 0, 75)) @ Matrix.Rotation(radians(a), 4, 'Y') @ Matrix.Translation((0, 0, -75))))
    # Flip-up rear aperture and A2-style front post.
    g.add('frame', box(A, (0, -38, 104), (22, 32, 8), 1.5))
    rear = extrude(A, [(-48, 108), (-30, 108), (-34, 124), (-36, 134), (-42, 134), (-44, 124)], -8, 8, 1.4)
    cut(rear, cyl(A, (0, -40, 128), 2, 30, 'Y', 10))
    g.add('frame', rear)
    g.add('frame', box(A, (0, 380, 104), (22, 26, 8), 1.5))
    for x in (-6.5, 6.5):
        g.add('frame', extrude(A, [(372, 108), (388, 108), (386, 132), (376, 132)], x - 1.8, x + 1.8, .6))
    g.add('frame', extrude('blued', [(378, 108), (384, 108), (382.5, 128), (379.5, 128)], -1.3, 1.3, .3))
    # Controls: mag release, bolt catch, selector, takedown pins.
    g.add('frame', cyl('steel', (12.5, 48, 43), 4.5, 3, 'X', 10), box(A, (-12.5, 28, 46), (3, 16, 10), 1))
    g.add('frame', extrude('steel', [(-52, 46), (-38, 50), (-36, 46), (-50, 42)], -13.5, -11, .6))
    pins(g, 'steel', [(-66, 50), (106, 50)], 2.6, 25)
    # Grip.
    gp = grip_profile(-18, 30, 105, 38, 22)
    g.add('frame', extrude('polymer', gp, -13, 13, 3.5, 2))
    # Charging handle and bolt carrier (slide).
    g.add('slide', extrude('blued', [(-96, 84), (-74, 84), (-74, 94), (-96, 94)], -9, 9, 1.2))
    g.add('slide', extrude('blued', [(-96, 86), (-90, 86), (-90, 93), (-96, 93)], -20, 20, 1.5))
    g.add('slide', box('steel', (5.5, 38, 73), (1.5, 50, 10), .3))
    stanag(g, 49, 52)
    meta = dict(grip=grip_centre(-18, 30, 105, 38, 22), sight=128, muzzle=515, support=(285, 50),
                origins=dict(mag=(0, 80, -40), slide=(0, -80, 88)), trigger=(3, 22))
    return g, meta


# ---------------------------------------------------------------- Viper SMG
def smg():
    g = Gun('smg')
    S, P = 'parker', 'polymer'
    rec = section(S, [(-92, 0, 76, 34, 46, 9), (186, 0, 76, 34, 46, 9)], 16, 'rec')
    cut(rec, box(S, (14, 40, 82), (8, 48, 14), 0))
    g.add('frame', rec)
    g.add('frame', box('blued', (9, 40, 82), (2, 46, 12), .3))
    for y in (-60, 140):
        g.add('frame', box(S, (0, y, 100), (20, 12, 4), 1))
    g.add('frame', cyl(S, (0, 258, 93), 10, 148, 'Y', 14))
    g.add('frame', lathe(S, [(185, 0), (185, 23), (190, 23), (190, 0)], 16, 0, 76))
    g.add('frame', lathe('blued', [(186, 8.5), (322, 8.5), (322, 10.5), (346, 10.5), (346, 3.6), (340, 3.6)], 14))
    for a in (90, 210, 330):
        g.add('frame', move(box('blued', (0, 330, 86), (4, 10, 3), .5),
                            Matrix.Translation((0, 0, 75)) @ Matrix.Rotation(radians(a - 90), 4, 'Y') @ Matrix.Translation((0, 0, -75))))
    # Hooded front sight on the cocking tube, drum rear sight.
    g.add('frame', extrude(S, [(298, 98), (322, 98), (320, 110), (300, 110)], -7, 7, 1))
    g.add('frame', ring(S, 302, 316, 12, 9.5, 16, 0, 121))
    g.add('frame', box('blued', (0, 309, 113), (2.2, 3, 12), .3))
    g.add('frame', box(S, (0, -62, 102), (20, 22, 6), 1.5))
    drum = cyl(S, (0, -62, 113), 10.5, 18, 'X', 16)
    cut(drum, cyl(S, (0, -62, 120), 1.7, 30, 'Y', 8))
    g.add('frame', drum)
    # Slimline handguard with ribs.
    hg = section(P, [(190, 0, 63, 44, 40, 13), (298, 0, 63, 44, 40, 13), (304, 0, 66, 38, 32, 11)], 16, 'hg')
    g.add('frame', hg)
    for k in range(6):
        g.add('frame', box(P, (0, 204 + k * 15, 42.6), (34, 6, 2), .8))
    # Trigger group and grip, magwell, push pins, selector.
    housing = extrude(P, [(-74, 53), (40, 53), (40, 40), (28, 28), (14, 12), (-14, 12), (-20, 22), (-40, 32), (-74, 40)],
                      -12, 12, 2.2, name='housing')
    cut(housing, extrude(P, [(-12, 30), (10, 30), (20, 20), (12, 17), (-8, 17)], -20, 20, 0))
    g.add('frame', housing)
    g.add('frame', extrude('steel', [(-3, 32), (3, 32), (5.5, 25), (5, 19), (1.5, 18.5), (2, 25)], -3, 3, .8))
    g.add('frame', extrude(P, grip_profile(-34, 33, 100, 37, 15), -13, 13, 3.5, 2))
    g.add('frame', extrude(S, [(38, 54), (86, 54), (86, 18), (82, 12), (38, 12)], -12.5, 12.5, 1.6))
    g.add('frame', extrude('steel', [(-48, 58), (-34, 62), (-33, 58), (-46, 54)], -13.5, -12, .6))
    pins(g, 'steel', [(-70, 47), (30, 47)], 2.4, 26)
    # A2 fixed stock.
    stock = extrude(P, [(-92, 99), (-110, 103), (-300, 100), (-336, 104), (-336, 10), (-312, 8), (-240, 40),
                        (-130, 50), (-92, 54)], -18, 18, 4, 2, name='stock')
    g.add('frame', stock)
    g.add('frame', box('rubber', (0, -341, 57), (38, 10, 96), 3))
    # Cocking handle (slide) folded forward on the left of the tube.
    g.add('slide', box('blued', (-14, 298, 93), (10, 8, 8), 1.5))
    g.add('slide', extrude('polymer', [(292, 90), (304, 90), (303, 97), (293, 97)], -36, -18, 1.5))
    # Curved 9mm magazine.
    pts_f, pts_b = [], []
    for i in range(7):
        s = i / 6
        dy, z = 40 * s ** 1.5, 50 - s * 196
        pts_f.append((76 + dy, z)); pts_b.append((46 + dy - 1.5 * s, z))
    g.add('mag', extrude('parker', pts_f + pts_b[::-1], -10.5, 10.5, 1.4, name='mag'))
    g.add('mag', extrude('polymer', [(82, -146), (126, -146), (124, -156), (84, -157)], -12, 12, 2))
    meta = dict(grip=grip_centre(-34, 33, 100, 37, 15), sight=120, muzzle=346, support=(255, 43),
                origins=dict(mag=(0, 70, -50), slide=(0, 298, 93)), trigger=(3, 24))
    return g, meta


# ---------------------------------------------------------------- M12 pump shotgun
def shotgun():
    g = Gun('shotgun')
    S = 'blued'
    rec = extrude(S, [(-48, 40), (170, 40), (170, 88), (164, 95), (40, 99), (-30, 99), (-48, 92)], -16, 16, 2.5, 2, name='rec')
    cut(rec, box(S, (0, 85, 40), (24, 100, 12), 0), box(S, (16, 80, 76), (10, 80, 24), 0))
    g.add('frame', rec)
    g.add('frame', box('steel', (10, 80, 76), (2, 78, 22), .4))
    plate = extrude(S, [(-40, 40), (70, 40), (66, 28), (-36, 28)], -12, 12, 1.5)
    g.add('frame', plate)
    guard = extrude(S, [(-28, 30), (42, 30), (40, 10), (20, 2), (-12, 2), (-26, 12)], -6, 6, 1.6)
    cut(guard, extrude(S, [(-18, 28), (32, 28), (30, 14), (16, 8), (-8, 8), (-16, 14)], -10, 10, 0))
    g.add('frame', guard)
    g.add('frame', extrude('steel', [(-2, 32), (4, 32), (6, 24), (5, 15), (1.5, 14.5), (2, 24)], -3, 3, .8))
    g.add('frame', cyl('steel', (-13, 56, 52), 3.5, 4, 'X', 10), box('steel', (0, 40, 41), (6, 10, 4), 1))
    pins(g, 'steel', [(-20, 34), (50, 34)], 2.2, 33)
    # Barrel with bead, magazine tube, cap and barrel clamp.
    g.add('frame', lathe(S, [(170, 12.5), (720, 11.2), (720, 9.2), (712, 9.2)], 16))
    g.add('frame', lathe('steel', [(707, 0), (707, 2.2), (711, 2.2), (711, 0)], 8, 0, 88.5))
    g.add('frame', lathe(S, [(170, 11.5), (640, 11.5)], 16, 0, 50))
    g.add('frame', lathe(S, [(638, 12.5), (662, 12.5), (668, 10), (672, 0)], 16, 0, 50))
    g.add('frame', extrude(S, [(616, 44), (632, 44), (632, 84), (616, 84)], -9, 9, 2))
    # Pump: ribbed polymer forend on action bars (slide).
    pump = section('polymer', [(250, 0, 52, 44, 42, 15), (256, 0, 52, 48, 46, 17), (434, 0, 52, 48, 46, 17), (440, 0, 52, 44, 42, 15)], 16, 'pump')
    g.add('slide', pump)
    for k in range(10):
        g.add('slide', move(ring('polymer', 270 + k * 16, 276 + k * 16, 24.6, 20, 16, 0, 52), Matrix()))
    for x in (-13, 13):
        g.add('slide', box('steel', (x, 210, 55), (2, 90, 8), .3))
    # Wooden stock with comb drop, wrist and rubber recoil pad.
    # Real drop at comb and heel: the comb sits well below the sight line so the stock clears the eye.
    stock = extrude('wood', [(-46, 94), (-110, 80), (-385, 62), (-388, 56), (-392, -76), (-380, -80), (-250, -40),
                             (-150, -2), (-95, 18), (-62, 30), (-46, 40)], -18, 18, 5, 2, name='stock')
    g.add('frame', stock)
    g.add('frame', extrude('rubber', [(-388, 64), (-402, 64), (-406, 58), (-406, -78), (-402, -84), (-388, -80)], -19, 19, 3))
    # Loading shell (shotgun_mag, moved by the reload): 12 gauge, red hull, brass head.
    g.add('mag', lathe('red', [(100, 0), (100, 9.6), (156, 9.6), (158, 8), (158, 0)], 12, 0, 56))
    g.add('mag', lathe('brass', [(88, 0), (88, 10.6), (90, 10.6), (90, 9.9), (104, 9.9), (104, 0)], 12, 0, 56))
    meta = dict(grip=(-88, 50), sight=92, muzzle=720, support=(345, 29), wrist=True,
                origins=dict(slide=(0, 345, 52), mag=(0, 123, 56)), trigger=(4, 22))
    return g, meta


# ---------------------------------------------------------------- Bulldog .44 revolver
def revolver():
    g = Gun('revolver')
    S = 'steel'
    axis_z = 61
    frame = extrude(S, [(-30, 30), (72, 30), (72, 100), (62, 102), (-8, 102), (-26, 96), (-36, 82), (-36, 52)],
                    -17, 17, 2.5, 2, name='frame')
    cut(frame, box(S, (0, 31, 61.5), (40, 50, 47), 0))
    for x in (-1, 1):
        cut(frame, box(S, (x * 20, 28, 96), (21, 68, 18), 0))
    cut(frame, box(S, (0, -26, 96), (12, 24, 30), 0))
    g.add('frame', frame)
    g.add('frame', box(S, (-17.5, -10, 74), (3, 14, 8), 1.5))
    # Barrel: full underlug, ventilated top rib, crown.
    g.add('frame', lathe(S, [(70, 11), (228, 11), (228, 9), (226, 4.5)], 16))
    g.add('frame', extrude(S, [(70, 84), (228, 84), (228, 91), (70, 92)], -5.5, 5.5, 1.2))
    g.add('frame', extrude(S, [(70, 72), (228, 72), (228, 56), (222, 50), (80, 50), (70, 54)], -9, 9, 2.5, 2))
    g.add('frame', lathe('blued', [(227, 0), (227, 4.4), (228.5, 4.4)], 12))
    # Sights.
    rear = extrude('blued', [(-20, 101), (-4, 101), (-4, 109), (-20, 109)], -6, 6, 1)
    cut(rear, box('blued', (0, -12, 108), (3, 20, 6), 0))
    g.add('frame', rear)
    g.add('frame', extrude('blued', [(204, 90), (222, 90), (222, 106), (214, 106)], -1.8, 1.8, .4))
    g.add('frame', box('red', (0, 220, 102), (3.8, 3, 5), .3))
    # Grip frame, trigger guard, trigger, wood grip.
    g.add('frame', extrude(S, [(-36, 52), (0, 40), (8, 26), (-30, 26)], -9, 9, 2))
    guard = extrude(S, [(-6, 40), (40, 40), (38, 26), (24, 16), (2, 16), (-6, 26)], -5, 5, 1.5)
    cut(guard, extrude(S, [(0, 37), (32, 37), (30, 28), (20, 21), (5, 21), (0, 28)], -10, 10, 0))
    g.add('frame', guard)
    g.add('frame', extrude('blued', [(8, 40), (14, 40), (16, 32), (14, 24), (10, 23), (11, 32)], -3, 3, .8))
    g.add('frame', extrude('wood', grip_profile(-2, 44, 86, 36, 22, 2.8), -17.5, 17.5, 4, 2))
    # Hammer (slide), pivoting at its pin.
    g.add('slide', extrude('blued', [(-34, 80), (-20, 80), (-18, 94), (-30, 104), (-46, 112), (-50, 108), (-38, 96)], -4, 4, 1))
    # Cylinder, crane and ejector rod swing out together (mag).
    cylinder = lathe(S, [(6, 18), (8, 21.5), (52, 21.5), (54, 19)], 24, 0, axis_z)
    for k in range(6):
        a = radians(30 + 60 * k)
        cut(cylinder, cyl(S, (24 * cos(a), 34, axis_z + 24 * sin(a)), 5.6, 32, 'Y', 10))
    g.add('mag', cylinder)
    for k in range(6):
        a = radians(90 + 60 * k)
        x, z = 14 * cos(a), axis_z + 14 * sin(a)
        g.add('mag', lathe('glass', [(54, 0), (54, 5.8), (54.6, 5.8), (54.6, 0)], 10, x, z))
        g.add('mag', lathe('brass', [(2, 0), (2, 6.4), (5.6, 6.4), (5.6, 0)], 10, x, z))
    g.add('mag', lathe(S, [(54, 3.5), (128, 3.5), (128, 4.8), (132, 4.8), (132, 0)], 10, 0, axis_z))
    g.add('mag', extrude(S, [(54, 40), (62, 40), (62, 66), (54, 66)], -11, 4, 1.5))
    meta = dict(grip=grip_centre(-2, 44, 86, 36, 22), sight=106, muzzle=228,
                origins=dict(mag=(-10, 58, 43), slide=(0, -27, 82)), trigger=(13, 30))
    return g, meta


# ---------------------------------------------------------------- TR-3 bullpup
def burst():
    g = Gun('burst')
    P = 'od'
    body = extrude(P, [(150, 96), (150, 52), (140, 42), (16, 42), (10, 38), (-70, 38), (-110, 32), (-210, 30),
                       (-330, 18), (-470, 10), (-482, 16), (-482, 92), (-470, 98), (-300, 100), (-230, 98), (-210, 96)],
                   -25, 25, 5, 2, name='body')
    cut(body, box(P, (24, -240, 70), (8, 62, 18), 0))
    cut(body, box(P, (0, -170, 26), (25, 62, 30), 0))
    g.add('frame', body)
    g.add('frame', box('blued', (20.5, -240, 70), (2, 60, 16), .3))
    g.add('frame', box('rubber', (0, -488, 54), (52, 14, 90), 4))
    g.add('frame', extrude(P, [(-300, 100), (-420, 104), (-470, 100), (-470, 96), (-300, 96)], -18, 18, 3))
    # Full-length top rail and a holographic sight.
    rail(g, 'frame', 'anod', -230, 140, 96, 21, pitch=12)
    g.add('frame', box('polymer', (0, -20, 109), (34, 82, 10), 2))
    hood = extrude('polymer', [(-58, 112), (18, 112), (18, 152), (10, 156), (-50, 156), (-58, 150)], -17, 17, 2.5, 2)
    cut(hood, box('polymer', (0, -20, 133), (26, 100, 34), 0))
    g.add('frame', hood)
    # No glass mesh: the window stays open and the game draws the illuminated reticle (motions.ts).
    g.add('frame', cyl('polymer', (19, -10, 126), 5, 8, 'X', 10))
    # Trigger guard sweeping back to the grip, trigger, grip, ambidextrous fire selector.
    guard = extrude(P, [(18, 42), (26, 40), (6, -64), (-38, -76), (-44, -68), (-4, -54), (12, 38)], -7, 7, 2)
    g.add('frame', guard)
    g.add('frame', extrude('steel', [(-2, 40), (4, 40), (6, 30), (5, 22), (1.5, 21.5), (2, 30)], -3, 3, .8))
    g.add('frame', extrude('polymer', grip_profile(-14, 40, 100, 38, 18), -13, 13, 3.5, 2))
    g.add('frame', cyl('polymer', (-26, -40, 60), 6, 4, 'X', 10))
    # Barrel and muzzle brake.
    g.add('frame', lathe('parker', [(150, 10.5), (270, 9.5), (270, 12), (306, 12), (306, 4), (300, 4)], 14))
    for y in (278, 288, 298):
        for x in (-1, 1):
            g.add('frame', box('rubber', (x * 9, y, 75), (6, 4, 10), 0))
    # Charging handle (slide) on the left, forward.
    g.add('slide', extrude('polymer', [(62, 74), (78, 74), (76, 84), (64, 84)], -36, -24, 2))
    g.add('slide', box('steel', (-23, 70, 79), (4, 10, 6), .5))
    stanag(g, -201, 38, 168, 20)
    meta = dict(grip=grip_centre(-14, 40, 100, 38, 18), sight=131, muzzle=306, support=(110, 42),
                origins=dict(mag=(0, -170, -40), slide=(-30, 70, 79)), trigger=(3, 30))
    return g, meta


# ---------------------------------------------------------------- Hammer LMG
def lmg():
    g = Gun('lmg')
    S, P = 'parker', 'polymer'
    rec = extrude(S, [(-72, 40), (232, 40), (232, 108), (-60, 110), (-72, 100)], -24, 24, 2.5, name='rec')
    cut(rec, box(S, (24, 40, 72), (8, 70, 18), 0))
    cut(rec, box(S, (-24, 100, 100), (8, 90, 14), 0))
    g.add('frame', rec)
    g.add('frame', box('blued', (19.5, 40, 72), (2, 68, 16), .3))
    for z in (52, 90):
        for x in (-25, 25):
            g.add('frame', box(S, (x, 80, z), (2, 300, 5), .5))
    g.add('frame', box(S, (0, 50, 109), (40, 120, 3), .5))  # feed tray
    # Feed cover (cover) hinged at its front edge, with the rear sight.
    g.add('cover', extrude(S, [(-58, 110), (154, 110), (160, 116), (154, 126), (-48, 128), (-58, 122)], -25, 25, 2.5, 2))
    g.add('cover', box(S, (0, -40, 134), (24, 18, 12), 1.5))
    rear = extrude(S, [(-48, 140), (-32, 140), (-36, 150), (-44, 150)], -9, 9, 1)
    cut(rear, cyl(S, (0, -40, 146), 2, 30, 'Y', 8))
    g.add('cover', rear)
    g.add('cover', box('steel', (0, -56, 118), (30, 6, 8), 1))
    # Pistol grip, trigger guard, trigger.
    g.add('frame', extrude(P, [(-60, 40), (36, 40), (36, 28), (-60, 28)], -14, 14, 2))
    guard = extrude(P, [(-26, 30), (38, 30), (36, 12), (16, 2), (-14, 2), (-26, 12)], -6, 6, 1.6)
    cut(guard, extrude(P, [(-16, 28), (28, 28), (26, 14), (12, 8), (-8, 8), (-16, 14)], -10, 10, 0))
    g.add('frame', guard)
    g.add('frame', extrude('steel', [(-2, 32), (4, 32), (6, 24), (5, 15), (1.5, 14.5), (2, 24)], -3, 3, .8))
    g.add('frame', extrude(P, grip_profile(-26, 30, 100, 38, 18), -13, 13, 3.5, 2))
    # Stock with a skeleton cut-out.
    stock = extrude(P, [(-72, 104), (-110, 100), (-390, 96), (-404, 90), (-404, 0), (-390, -8), (-330, 4),
                        (-200, 40), (-110, 50), (-72, 52)], -20, 20, 5, 2, name='stock')
    cut(stock, extrude(P, [(-150, 80), (-340, 76), (-350, 64), (-340, 30), (-210, 52), (-150, 60)], -30, 30, 0))
    g.add('frame', stock)
    g.add('frame', box('rubber', (0, -410, 48), (42, 12, 100), 3))
    # Handguard, heat shield, barrel, gas tube, front sight, flash hider, folded bipod, carry handle.
    hg = section(P, [(232, 0, 58, 50, 44, 14), (372, 0, 58, 50, 44, 14), (380, 0, 62, 42, 34, 12)], 16, 'hg')
    g.add('frame', hg)
    for k in range(7):
        g.add('frame', box(P, (0, 246 + k * 18, 35.5), (38, 7, 2), .8))
    shield = extrude(S, [(232, 86), (440, 86), (440, 96), (420, 102), (232, 102)], -15, 15, 2)
    g.add('frame', shield)
    for k in range(6):
        g.add('frame', box('rubber', (0, 255 + k * 30, 102.2), (18, 14, 1), 0))
    g.add('frame', lathe(S, [(232, 12), (640, 11), (640, 13.5), (690, 13.5), (692, 4), (686, 4)], 16))
    for k in range(4):
        g.add('frame', box('rubber', (0, 650 + k * 10, 88.6), (4, 5, 1.2), 0))
    g.add('frame', cyl(S, (0, 450, 50), 8, 140, 'Y', 12))
    g.add('frame', box(S, (0, 515, 60), (22, 30, 40), 3))
    g.add('frame', extrude(S, [(600, 84), (624, 84), (620, 142), (606, 142)], -3, 3, 1))
    g.add('frame', extrude(S, [(596, 84), (628, 84), (624, 136), (618, 136), (618, 96), (606, 96), (606, 136), (600, 136)], -9, 9, 1.2))
    for x in (-1, 1):
        g.add('frame', cyl('steel', (x * 10, 580, 38), 5, 130, 'Y', 8))
        g.add('frame', box('rubber', (x * 10, 650, 38), (12, 14, 12), 3))
    g.add('frame', box(S, (0, 518, 40), (34, 18, 12), 3))
    g.add('frame', box(S, (-14, 400, 92), (6, 20, 20), 1.5))
    g.add('frame', cyl('polymer', (-30, 400, 70), 6, 110, 'Y', 10))
    g.add('frame', box(S, (-22, 355, 72), (18, 6, 6), 1), box(S, (-22, 445, 72), (18, 6, 6), 1))
    # Ammo box and belt (mag): olive polymer box hung under the left of the receiver.
    g.add('mag', extrude('od', [(45, 36), (175, 36), (179, 30), (179, -72), (173, -78), (49, -78), (45, -72)], -42, 16, 4, 2))
    g.add('mag', box('od', (-13, 112, 38), (60, 134, 6), 2))
    g.add('mag', box('polymer', (17, 112, -20), (3, 40, 30), 1))
    for k in range(6):
        t = k / 5
        x = -44 + 16 * t
        z = 40 + 70 * t ** .8
        g.add('mag', lathe('brass', [(67, 0), (67, 4.8), (117, 4.8), (120, 3)], 6, x, z),
              lathe('copper', [(120, 3), (137, 1.2), (139, 0)], 6, x, z))
        g.add('mag', box('blued', (x, 92, z), (7, 8, 11), .5))
    # Charging handle (slide) on the right.
    g.add('slide', box('blued', (30, 150, 76), (14, 12, 10), 2))
    meta = dict(grip=grip_centre(-26, 30, 100, 38, 18), sight=146, muzzle=692, support=(300, 36),
                origins=dict(mag=(-13, 112, -20), cover=(0, 158, 118), slide=(30, 150, 76)), trigger=(3, 22))
    return g, meta


MODELED = dict(rifle=rifle, smg=smg, shotgun=shotgun, revolver=revolver, burst=burst, lmg=lmg)
