import { Building, BuildingType } from './Building';
import { Draw } from '../gameSystems/Draw';
import { DayNight } from '../gameSystems/DayNight';

import TorchIcon from '../../assets/img/buildings/torch/torch.png';
import TorchBaseImage from '../../assets/img/buildings/torch/torch_base.png';
import TorchFlameImage from '../../assets/img/buildings/torch/torch_flame.png';
import { GameClock } from '../gameSystems/GameClock';

const image = new Image();
const flameImage = new Image();

/** Огонь: спрайт-лист (scripts/make_torch_flame.py), левый верх кадра относительно левого верха основы */
const FLAME_FRAMES = 16;
const FLAME_FRAME_MS = 85;
const FLAME_OFFSET_X = -9.08;
const FLAME_OFFSET_Y = -18.58;

/** Яркость огня по ночи: зажигается в сумерках (как и свет в Lighting.render), днём не горит */
function flamePower(): number {
    return Math.max(0, Math.min(1, (DayNight.nightness - 0.2) / 0.5));
}

function hash(n: number): number {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/** Случайный кадр огня: каждый следующий отличается от предыдущего */
function flameFrame(seed: number): number {
    const slot = Math.floor(GameClock.now / FLAME_FRAME_MS);
    const pick = (s: number) => Math.floor(hash(s + seed * 13.7) * FLAME_FRAMES);
    const f = pick(slot);
    return f === pick(slot - 1) ? (f + 1 + Math.floor(hash(slot + seed) * (FLAME_FRAMES - 1))) % FLAME_FRAMES : f;
}

/** Строение: стоячий деревянный факел — ночью светит тёплым оранжевым светом */
export const TorchType: BuildingType = {
    key: 'torch',
    imageUrl: TorchIcon,
    image,
    cellsW: 1,
    cellsH: 1,
    displayWidth: 35,
    cost: { wood: 2 },
    population: 0,
    acceptsResources: false,
    lights: [
        // свет на земле вокруг факела
        { dx: 0, dy: -4, height: 118, radius: 380, color: [1.0, 0.58, 0.24], intensity: 1.3, flicker: 0.16, glow: 0 },
        // ореол в основании огня (низ кадра пламени — на 112.6 px выше низа основания)
        { dx: 0, dy: -116, height: 40, radius: 260, color: [1.0, 0.6, 0.25], intensity: 0.35, flicker: 0.2, glow: 0.9 },
    ],
    drawOverlay: (left: number, top: number, width: number, height: number, seed: number) => {
        const power = flamePower();
        if (power <= 0 || !flameImage.complete || flameImage.width <= 0) {
            return;
        }
        const k = width / image.width; //масштаб отрисовки относительно файла
        const fw = flameImage.width / FLAME_FRAMES;
        const frame = flameFrame(seed);
        // разгорается из чаши: растёт от низа и проявляется
        const grow = 0.35 + 0.65 * power;
        const h = flameImage.height * k;
        const bottom = top + FLAME_OFFSET_Y * k + h;
        Draw.ctx.globalAlpha *= power;
        Draw.ctx.drawImage(flameImage, frame * fw, 0, fw, flameImage.height,
            left + FLAME_OFFSET_X * k + fw * k * (1 - grow) / 2, bottom - h * grow, fw * k * grow, h * grow);
    },
    create: (col: number, row: number) => new Building(TorchType, col, row),
};

/** Ленивая загрузка картинок */
export function initTorch(): void {
    if (!image.src) {
        image.src = TorchBaseImage;
        flameImage.src = TorchFlameImage;
    }
}
