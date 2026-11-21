import { Building, BuildingType } from './Building';
import { Draw } from '../gameSystems/Draw';

import TorchIcon from '../../assets/img/buildings/torch/torch.png';
import TorchBaseImage from '../../assets/img/buildings/torch/torch_base.png';
import TorchFlameImage from '../../assets/img/buildings/torch/torch_flame.png';

const image = new Image();
const flameImage = new Image();

/** Огонь: спрайт-лист (scripts/make_torch_flame.py), левый верх кадра относительно левого верха основы */
const FLAME_FRAMES = 8;
const FLAME_FRAME_MS = 110;
const FLAME_OFFSET_X = -4.95;
const FLAME_OFFSET_Y = -8.26;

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
        { dx: 0, dy: -4, height: 170, radius: 380, color: [1.0, 0.58, 0.24], intensity: 1.3, flicker: 0.16, glow: 0 },
        // ореол у огня (сверху на столбе)
        { dx: 0, dy: -158, height: 40, radius: 260, color: [1.0, 0.6, 0.25], intensity: 0.35, flicker: 0.2, glow: 0.9 },
    ],
    drawOverlay: (left: number, top: number, width: number, height: number, seed: number) => {
        if (!flameImage.complete || flameImage.width <= 0) {
            return;
        }
        const k = width / image.width; //масштаб отрисовки относительно файла
        const fw = flameImage.width / FLAME_FRAMES;
        const frame = Math.floor((performance.now() + seed * 997) / FLAME_FRAME_MS) % FLAME_FRAMES;
        Draw.ctx.drawImage(flameImage, frame * fw, 0, fw, flameImage.height,
            left + FLAME_OFFSET_X * k, top + FLAME_OFFSET_Y * k, fw * k, flameImage.height * k);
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
