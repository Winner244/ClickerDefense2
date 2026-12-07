import { Building, BuildingType } from './Building';

import SpikeBarricadeImage from '../../assets/img/buildings/spikeBarricade/spike_barricade.png';
import SpikeBarricadeVImage from '../../assets/img/buildings/spikeBarricade/spike_barricade_v.png';

const image = new Image();
const imageV = new Image();

/**
 * Строение: шипастая баррикада — ряд заострённых кольев длиной с шалаш.
 * Монстр, бьющий баррикаду, сам получает урон (thornsDamage).
 * Сквозь неё стреляют с земли, но только по монстрам вплотную у кольев (shootsAdjacentOnly).
 * Два положения, как у частокола: поперёк экрана и вдоль (R при размещении).
 */
export const SpikeBarricadeType: BuildingType = {
    key: 'spikeBarricade',
    imageUrl: SpikeBarricadeImage,
    image,
    cellsW: 5,
    cellsH: 1,
    displayWidth: 220,
    cost: { wood: 20 },
    healthMax: 60,
    population: 0,
    acceptsResources: false,
    lights: [],
    thornsDamage: 1,
    shootsAdjacentOnly: true,
    create: (col: number, row: number) => new Building(SpikeBarricadeType, col, row),
};

/** Баррикада вдоль экрана (сверху вниз); цена и настройки — общие с SpikeBarricadeType */
export const SpikeBarricadeVType: BuildingType = {
    ...SpikeBarricadeType,
    key: 'spikeBarricadeV',
    imageUrl: SpikeBarricadeVImage,
    image: imageV,
    cellsW: 1,
    cellsH: 5,
    displayWidth: 99,
    baseType: SpikeBarricadeType,
    create: (col: number, row: number) => new Building(SpikeBarricadeVType, col, row),
};

SpikeBarricadeType.rotated = SpikeBarricadeVType;
SpikeBarricadeVType.rotated = SpikeBarricadeType;

/** Ленивая загрузка картинок */
export function initSpikeBarricade(): void {
    if (!image.src) {
        image.src = SpikeBarricadeImage;
    }
    if (!imageV.src) {
        imageV.src = SpikeBarricadeVImage;
    }
}
