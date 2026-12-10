import { Building, BuildingType } from './Building';

import WindmillImage from '../../assets/img/buildings/wheatField/windmill.png';
import WheatFieldGroundImage from '../../assets/img/buildings/wheatField/wheat_field_ground.png';

const image = new Image();
const groundImage = new Image();

/**
 * Строение (Земледелие): мельница посреди пшеничного поля — приносит еду каждую секунду.
 * Непроходима и просвечивает только мельница (основание в центре), поле — слой на земле: по нему ходят все.
 */
export const WheatFieldType: BuildingType = {
    key: 'wheatField',
    imageUrl: WindmillImage,
    image,
    cellsW: 6,
    cellsH: 4,
    displayWidth: 340,
    ground: { image: groundImage, cellsW: 24, cellsH: 24 },
    cost: { wood: 40, stone: 10 },
    population: 0,
    acceptsResources: false,
    foodPerSecond: 1,
    healthMax: Building.HEALTH_MAX * 10, //прочнее обычных строений в 10 раз
    create: (col: number, row: number) => new Building(WheatFieldType, col, row),
};

/** Ленивая загрузка картинок */
export function initWheatField(): void {
    if (!image.src) {
        image.src = WindmillImage;
        groundImage.src = WheatFieldGroundImage;
    }
}
