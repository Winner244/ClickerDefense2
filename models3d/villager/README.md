# 3D-модель жителя

Исходники ходьбы жителя к нам, по диагоналям и от нас (`src/assets/img/units/villager/villager_{front,front_left,back_left,back}.png`). Боковая ходьба (`villager_left.png`) нарисована в 2D, модель для неё не используется.

| Файл | Что это |
|---|---|
| `source_front.png` | исходная картинка: житель прямо спереди (вход Hunyuan3D) |
| `villager_shape.glb` | форма из Hunyuan3D-2, без цвета |
| `villager_color.glb` | форма с цветом в вершинах (проекция ракурсов сверху 45°) — **вход для анимаций** |
| `villager_walk.blend` | итог: модель после правок (худее, плоский живот), скелет, цикл шага, цвет ракурса «вниз-наискось» |
| `skin2d/*.png` | 2D-кадры «стоит» прежних листов (×4) — цвет каждого ракурса берётся из них |

Суставы и правки формы (похудение, вогнутый перед, `leg_reach`) — в `scripts/rigs/villager_3d.json`.

## Пересборка листов ходьбы

Кадры рендера пишутся в `src/assets/img/temp`. Blender: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.

```powershell
$B = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
$M = "models3d/villager"
$T = "src/assets/img/temp"
$U = "src/assets/img/units/villager"
$LIGHT = "--emission", "1.0", "--sun", "0.5", "--world", "0"

# 1. Рендер модели без 2D-цвета (для совмещения головы с 2D)
& $B -b --python scripts/blender_walk.py -- --mesh $M/villager_color.glb --rig scripts/rigs/villager_3d.json --name villager3d_base --views front,frontLeft,backLeft,back --frames 1 @LIGHT

# 2. Поля сдвигов: голова/капюшон модели на место головы в 2D
foreach ($p in @("front:front", "frontLeft:front_left", "backLeft:back_left", "back:back")) {
    $v, $f = $p.Split(":")
    python scripts/flow_align.py --render "$T/villager3d_base_${v}_stand.png" --ref "$M/skin2d/$f.png" --out "$T/_flow_$v.npy" --max 0.035
}

# 3. Ходьба: движение из 3D, цвет из 2D
& $B -b --python scripts/blender_walk.py -- --mesh $M/villager_color.glb --rig scripts/rigs/villager_3d.json --name villager3d_slim --views front,frontLeft,backLeft,back @LIGHT `
    --skin front=$M/skin2d/front.png --skin frontLeft=$M/skin2d/front_left.png --skin backLeft=$M/skin2d/back_left.png --skin back=$M/skin2d/back.png `
    --flow front=$T/_flow_front.npy --flow frontLeft=$T/_flow_frontLeft.npy --flow backLeft=$T/_flow_backLeft.npy --flow back=$T/_flow_back.npy `
    --mirror-arm frontLeft --legs-3d frontLeft

# 4. Листы в игру (общий масштаб 0.505, диагонали чуть меньше — под рост остальных)
python scripts/sheet_from_renders.py --name villager3d_slim --scale 0.505 `
    --map "front=$U/villager_front.png;$M/skin2d/front.png" `
    --map "frontLeft=$U/villager_front_left.png;$M/skin2d/front_left.png;0.963" `
    --map "backLeft=$U/villager_back_left.png;$M/skin2d/back_left.png;0.98" `
    --map "back=$U/villager_back.png;$M/skin2d/back.png"
```

Скрипт листов печатает «отступ под ногами» каждого ракурса — его вписать в `Villager.FOOT_PAD` (`src/gameApp/units/Villager.ts`), если изменился.

## С нуля (новая форма)

```powershell
python scripts/hunyuan3d_shape.py models3d/villager/source_front.png --name villager      # -> temp/villager_3d.glb
& $B -b --python scripts/blender_project_texture.py -- --mesh $T/villager_3d.glb `
    --view $T/villager_flat_front.png:0:0 --view $T/villager_front.png:0:45 --view $T/villager_left.png:90:45 `
    --view $T/villager_right.png:-90:45 --view $T/villager_back.png:180:45 --view $T/villager_backleft.png:135:45 `
    --out $T/villager_3d_color.glb
```

Новая форма — новые координаты: суставы и зоны в `villager_3d.json` разметить заново (срезы модели по высоте).

## Стрельба из лука (вниз, влево, вверх)

`villager_bow.blend` — поза стрельбы (кадры [прицел, выстрел]), лук и стрела — простая геометрия, цвета с игрового `act_bow_down.png`. Диагонали (`act_bow_down/up.png`) — прежние 2D.

```powershell
$BOW = "--mesh", "$M/villager_color.glb", "--rig", "scripts/rigs/villager_3d.json", "--action", "bow", "--name", "villager3d_bow"
& $B -b --python scripts/blender_walk.py -- @BOW @LIGHT --views front,back --bow-cant 40 `
    --skin front=$M/skin2d/front.png --skin back=$M/skin2d/back.png --flow front=$T/_flow_front.npy --flow back=$T/_flow_back.npy
& $B -b --python scripts/blender_walk.py -- @BOW @LIGHT --views left --bow-cant 0 --skin left=$M/skin2d/left.png
python scripts/sheet_from_renders.py --name villager3d_bow --suffixes 0,1 --scale 0.505 --no-fill `
    --map "front=$U/act_bow_front.png" --map "left=$U/act_bow_left.png" --map "back=$U/act_bow_back.png"
```

`skin2d/left.png` — кадр «стоит» игрового `villager_left.png`. Лук к нам/от нас наклонён (`--bow-cant 40`), в профиль — вертикально (иначе ребром к камере).

### Лук: модель лучника (используется в игре)

Прежний вариант с позой на скелете заменён: модель сгенерирована прямо из кадра-эталона `act_bow_down` (исходник `archer_source.png` = `act_bow_front_a`), поза, лук, стрела и тетива — в самой сетке.

| Файл | Что это |
|---|---|
| `archer_source.png` | исходник эталона (прицел наискось вниз, 1024 px) |
| `archer_shape.glb` / `archer_color.glb` | форма Hunyuan3D (`--octree 384`) / с цветом (проекция эталона + виды жителя) |
| `archer_strands.npy` | вершины натянутой тетивы (найдены по форме — тонкие нити) |
| `archer.blend` | сцена рендера: прицел и выстрел (без стрелы, тетива прямая) |

Точки стрелы и тетивы — `scripts/rigs/archer_3d.json`.

```powershell
python scripts/hunyuan3d_shape.py $M/archer_source.png --name archer --octree 384          # -> temp/archer_3d.glb
& $B -b --python scripts/blender_project_texture.py -- --mesh $T/archer_3d.glb --view $M/archer_source.png:0:0:4 `
    --view $T/villager_flat_front.png:0:0:0.3 --view $T/villager_back.png:180:20:1 --view $T/villager_left.png:90:20:1 `
    --view $T/villager_right.png:-90:20:1 --out $M/archer_color.glb
& $B -b --python scripts/blender_archer.py -- --mesh $M/archer_color.glb --rig scripts/rigs/archer_3d.json --name archer --views down=45,up=270,right=315
python scripts/sheet_from_renders.py --name archer --suffixes 0,1 --scale 0.405 --no-fill `
    --map "down=$U/act_bow_front.png" --map "up=$U/act_bow_back.png" --map "right=$U/act_bow_right.png"
```

Вбок — `act_bow_right` (влево — зеркало в коде), наискось — прежние 2D `act_bow_down/up`.
