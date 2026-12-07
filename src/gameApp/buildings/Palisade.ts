import { Building, BuildingType } from './Building';

import PalisadeHImage from '../../assets/img/buildings/palisade/palisade_h.png';
import PalisadeVImage from '../../assets/img/buildings/palisade/palisade_v.png';

const imageH = new Image();
const imageV = new Image();

/**
 * Строение: частокол — деревянная стена из заострённых кольев. Очень прочный, жителей не даёт, ресурсы не принимает.
 * Сквозь него с земли не стреляют (blocksShots) — только с вышки. Два положения: поперёк экрана и вдоль (R при размещении).
 */
export const PalisadeType: BuildingType = {
    key: 'palisade',
    imageUrl: PalisadeHImage,
    image: imageH,
    cellsW: 4,
    cellsH: 1,
    displayWidth: 176,
    cost: { wood: 25 },
    healthMax: 200,
    population: 0,
    acceptsResources: false,
    lights: [],
    blocksShots: true,
    create: (col: number, row: number) => new Building(PalisadeType, col, row),
};

/** Частокол вдоль экрана (сверху вниз): тот же частокол, повёрнутый; цена и настройки — общие с PalisadeType */
export const PalisadeVType: BuildingType = {
    key: 'palisadeV',
    imageUrl: PalisadeVImage,
    image: imageV,
    cellsW: 1,
    cellsH: 4,
    displayWidth: 62,
    cost: { wood: 25 },
    healthMax: 200,
    population: 0,
    acceptsResources: false,
    lights: [],
    blocksShots: true,
    baseType: PalisadeType,
    create: (col: number, row: number) => new Building(PalisadeVType, col, row),
};

PalisadeType.rotated = PalisadeVType;
PalisadeVType.rotated = PalisadeType;

/** Ленивая загрузка картинок */
export function initPalisade(): void {
    if (!imageH.src) {
        imageH.src = PalisadeHImage;
    }
    if (!imageV.src) {
        imageV.src = PalisadeVImage;
    }
}
