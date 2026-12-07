import { Resources } from './Resources';
import { ResourceMined } from './mined/ResourceMined';
import { Tree } from './mined/Tree';
import { FruitTree } from './mined/FruitTree';
import { Bush } from './mined/Bush';
import { Gamer, ResourceCost } from '../gamer/Gamer';
import { Draw } from '../gameSystems/Draw';
import { Camera } from '../gameSystems/Camera';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';

export type PlantKind = 'tree' | 'fruit_tree' | 'bush';

/** Растение в меню строительства (после изучения Травоведчества) */
export type PlantType = {
    key: string;
    kind: PlantKind;
    variant: number;
    imageUrl: string;
    cost: ResourceCost;
};

type SavedPlant = { kind: PlantKind; x: number; y: number; variant: number };

type Rect = { left: number; top: number; right: number; bottom: number };

/** Посадка деревьев и кустов игроком - единичный статичный класс */
export class Planting {
    static readonly TREE_COST: ResourceCost = { wood: 10 };
    static readonly BUSH_COST: ResourceCost = { wood: 1 };
    /** Ягодный куст и плодовое дерево дополнительно стоят еды */
    static readonly BERRY_FOOD_COST: number = 10;

    static readonly available: PlantType[] = [
        ...Tree.EDITOR_VARIANT_IMAGE_URLS.map((url, i) => Planting.makeType('tree', i, url)),
        Planting.makeType('fruit_tree', 0, FruitTree.EDITOR_IMAGE_URL),
        ...Bush.EDITOR_VARIANT_IMAGE_URLS.map((url, i) => Planting.makeType('bush', i, url)),
    ];

    /** Растение, которое сейчас сажаем (null — режим выключен) */
    static placing: PlantType | null = null;

    private static _ghost: ResourceMined | null = null;
    private static readonly _saved = new ObservableSavedValue<SavedPlant[]>('planted', []);
    /** Изученные растения (ключи PlantType) — только они есть в меню строительства */
    private static readonly _known = new ObservableSavedValue<string[]>('planting_known', []);

    static isKnown(type: PlantType): boolean {
        return (Planting._known.value ?? []).includes(type.key);
    }

    /** Изученные растения в порядке списка */
    static get known(): PlantType[] {
        return Planting.available.filter(t => Planting.isKnown(t));
    }

    static learn(type: PlantType): void {
        if (!Planting.isKnown(type)) {
            Planting._known.value = [...(Planting._known.value ?? []), type.key];
        }
    }

    /** Убрать из меню строительства */
    static forget(type: PlantType): void {
        Planting._known.value = (Planting._known.value ?? []).filter(k => k !== type.key);
        if (Planting.placing === type) {
            Planting.cancelPlacing();
        }
    }

    /** Подписка на изучение/забывание (в том числе в другой вкладке) */
    static subscribeKnown(listener: () => void): () => void {
        return Planting._known.subscribe(() => listener(), false);
    }

    /** Тип растения в меню по дереву/кусту на карте */
    static typeOf(resource: ResourceMined): PlantType | null {
        const key = resource instanceof FruitTree ? 'fruit_tree_0'
            : resource instanceof Bush ? `bush_${resource.variant}`
            : resource instanceof Tree ? `tree_${resource.variant}`
            : null;
        return Planting.available.find(t => t.key === key) ?? null;
    }

    private static makeType(kind: PlantKind, variant: number, imageUrl: string): PlantType {
        const isBerry = kind === 'fruit_tree' || (kind === 'bush' && Bush.isBerryVariant(variant));
        const base = kind === 'bush' ? Planting.BUSH_COST : Planting.TREE_COST;
        return {
            key: `${kind}_${variant}`,
            kind,
            variant,
            imageUrl,
            cost: isBerry ? { ...base, food: Planting.BERRY_FOOD_COST } : base,
        };
    }

    /** Название в локали ActionsPanel.Plants */
    static nameKey(type: PlantType): 'Tree' | 'FruitTree' | 'Bush' | 'BerryBush' {
        if (type.kind === 'tree') {
            return 'Tree';
        }
        if (type.kind === 'fruit_tree') {
            return 'FruitTree';
        }
        return Bush.isBerryVariant(type.variant) ? 'BerryBush' : 'Bush';
    }

    private static create(kind: PlantKind, x: number, y: number, variant: number): ResourceMined {
        switch (kind) {
            case 'tree':
                Tree.init();
                return new Tree(x, y, variant);
            case 'fruit_tree':
                FruitTree.init();
                return new FruitTree(x, y);
            case 'bush':
                Bush.init();
                return new Bush(x, y, variant);
        }
    }

    // ---------- сохранение ----------

    /** Посаженные растения из прошлой игры (после загрузки карты) */
    static loadSaved(): void {
        (Planting._saved.value ?? []).forEach(p => {
            if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
                const plant = Planting.create(p.kind, p.x, p.y, p.variant ?? 0);
                plant.isPlanted = true;
                Resources.AddResource(plant);
            }
        });
    }

    static save(): void {
        Planting._saved.value = Resources.allMined
            .filter(r => r.isPlanted)
            .map(r => ({
                kind: r instanceof FruitTree ? 'fruit_tree' : r instanceof Bush ? 'bush' : 'tree',
                x: Math.round(r.x),
                y: Math.round(r.y),
                variant: (r as Tree | Bush).variant ?? 0,
            }));
    }

    // ---------- размещение ----------

    static startPlacing(type: PlantType): void {
        Planting.placing = type;
        Planting._ghost = null;
    }

    static cancelPlacing(): void {
        Planting.placing = null;
        Planting._ghost = null;
    }

    private static intersects(a: Rect, b: Rect): boolean {
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }

    /** Растение с низом в точке курсора */
    private static makeGhost(type: PlantType, worldX: number, worldY: number): ResourceMined {
        const plant = Planting.create(type.kind, 0, 0, type.variant);
        plant.x = worldX - plant.width / 2;
        plant.y = worldY - plant.height;
        return plant;
    }

    /** Основание не налезает на другие деревья/кусты и на строения */
    private static canPlace(plant: ResourceMined, blocked: Rect[]): boolean {
        const base = plant.obstacleRect;
        return !Resources.allMined.some(r => Planting.intersects(r.obstacleRect, base))
            && !blocked.some(b => Planting.intersects(b, base));
    }

    /**
     * Мышь в режиме посадки. blocked — основания строений.
     * Возвращает посаженное растение (или null, если не посажено).
     */
    static handleMouse(worldX: number, worldY: number, isClick: boolean, blocked: Rect[], isFree: boolean): ResourceMined | null {
        const type = Planting.placing;
        if (!type) {
            return null;
        }
        const plant = Planting.makeGhost(type, worldX, worldY);
        Planting._ghost = plant;
        if (!isClick || !Planting.canPlace(plant, blocked)) {
            return null;
        }
        if (!isFree && !Gamer.spend(type.cost)) {
            return null;
        }
        plant.isPlanted = !isFree;
        Resources.AddResource(plant);
        if (!isFree) {
            Planting.save();
        }
        return plant;
    }

    /** Полупрозрачный призрак растения и его основание (в координатах мира) */
    static drawPlacement(blocked: Rect[]): void {
        const plant = Planting._ghost;
        if (!Planting.placing || !plant || !plant.image.complete) {
            return;
        }
        const isAllowed = Planting.canPlace(plant, blocked);
        const base = plant.obstacleRect;
        const ctx = Draw.ctx;
        ctx.save();
        ctx.fillStyle = isAllowed ? 'rgba(80, 220, 90, 0.35)' : 'rgba(230, 50, 40, 0.4)';
        ctx.strokeStyle = isAllowed ? 'rgba(120, 255, 130, 0.9)' : 'rgba(255, 80, 70, 0.9)';
        ctx.lineWidth = 2 / Camera.zoom;
        ctx.fillRect(base.left, base.top, base.right - base.left, base.bottom - base.top);
        ctx.strokeRect(base.left, base.top, base.right - base.left, base.bottom - base.top);
        ctx.globalAlpha = isAllowed ? 0.75 : 0.45;
        ctx.drawImage(plant.image, plant.x, plant.y, plant.width, plant.height);
        ctx.restore();
    }
}

// дерево под новым строением убрано — обновляем список посаженных
Resources.onPlantedRemoved = () => Planting.save();
