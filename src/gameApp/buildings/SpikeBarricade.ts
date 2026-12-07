import { Building, BuildingType } from './Building';

import SpikeBarricadeImage from '../../assets/img/buildings/spikeBarricade/spike_barricade.png';

const image = new Image();

/**
 * Строение: шипастая баррикада — ряд заострённых кольев длиной с шалаш.
 * Монстр, бьющий баррикаду, сам получает урон (thornsDamage).
 * Сквозь неё стреляют с земли, но только по монстрам вплотную у кольев (shootsAdjacentOnly).
 */
export const SpikeBarricadeType: BuildingType = {
    key: 'spikeBarricade',
    imageUrl: SpikeBarricadeImage,
    image,
    cellsW: 5,
    cellsH: 2, //картинка уходит по диагонали вглубь — основание на две клетки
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

/** Ленивая загрузка картинки */
export function initSpikeBarricade(): void {
    if (!image.src) {
        image.src = SpikeBarricadeImage;
    }
}
