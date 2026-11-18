import { Resources } from './Resources';
import { Tree } from './mined/Tree';
import { FruitTree } from './mined/FruitTree';
import { Bush } from './mined/Bush';
import { Floor } from '../floor/Floor';
import { Grass } from '../floor/Grass';
import { Ground } from '../floor/Ground';
import { Animals } from '../animals/Animals';
import { Deer } from '../animals/Deer';
import { Hare } from '../animals/Hare';
import { Wolf } from '../animals/Wolf';
import { AnimalsStorage } from '../animals/AnimalsStorage';
import { ObjectScale } from '../../models/objects/ObjectScale';

export type MapResourceType = 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare' | 'wolf';

export interface MapResourceDto {
    type: MapResourceType;
    id?: string;
    x: number;
    y: number;
    variant?: number;
    radius?: number;
    scale?: number;
    /** Декаль пола под поверхностью земли */
    below?: boolean;
}

export class MapStorage {
    private static readonly TEMP_KEY = 'temp-map';
    private static readonly SAVED_KEY = 'saved-map';
    private static readonly TEMP_GROUND_KEY = 'temp-ground';
    private static readonly SAVED_GROUND_KEY = 'saved-ground';

    /** Поверхность земли: сохранённая (или рабочая из редактора), иначе — сгенерированная */
    static loadGround(isWorking: boolean): void {
        const keys = isWorking ? [MapStorage.TEMP_GROUND_KEY, MapStorage.SAVED_GROUND_KEY] : [MapStorage.SAVED_GROUND_KEY];
        for (const key of keys) {
            const raw = localStorage.getItem(key);
            const cells = raw ? Ground.deserialize(raw) : null;
            if (cells) {
                Ground.setCells(cells);
                return;
            }
        }
        Ground.generate();
    }

    static saveTempGround(): void {
        try {
            localStorage.setItem(MapStorage.TEMP_GROUND_KEY, Ground.serialize());
        }
        catch (error) {
            console.error('MapStorage.saveTempGround error', error);
        }
    }

    static loadSaved(): MapResourceDto[] {
        return this.safeRead(MapStorage.SAVED_KEY);
    }

    static loadTemp(): MapResourceDto[] {
        return this.safeRead(MapStorage.TEMP_KEY);
    }

    static loadWorking(): MapResourceDto[] {
        const temp = this.loadTemp();
        if (temp.length) {
            return temp;
        }

        return this.loadSaved();
    }

    static applyMap(map: MapResourceDto[]): void {
        Resources.clear();
        Floor.clear();
        Animals.init();
        map.forEach(item => this.spawnResource(item));
        Resources.resortMined();
    }

    static persistTempFromResources(): MapResourceDto[] {
        const map = MapStorage.exportFromResources();
        MapStorage.saveTemp(map);
        return map;
    }

    static saveTemp(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.TEMP_KEY, map);
    }

    static saveSaved(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.SAVED_KEY, map);
    }

    static commitTempToSaved(): void {
        AnimalsStorage.reset(); //карта изменена — звери в игре снова берутся с неё
        const tempGround = localStorage.getItem(MapStorage.TEMP_GROUND_KEY);
        if (tempGround) {
            localStorage.setItem(MapStorage.SAVED_GROUND_KEY, tempGround);
        }
        const temp = this.loadTemp();
        if (temp.length) {
            this.saveSaved(temp);
        }
        else {
            localStorage.removeItem(MapStorage.SAVED_KEY);
        }
    }

    static exportFromResources(): MapResourceDto[] {
        const map: MapResourceDto[] = [];

        Resources.allMined.forEach(resource => {
          if (resource instanceof FruitTree) {
            map.push({
              type: 'fruit_tree',
              x: resource.x,
              y: resource.y,
              scale: MapStorage.scaleOrUndefined(resource.scale),
            });
          }
          else if (resource instanceof Bush) {
              map.push({
                  type: 'bush',
                  x: resource.x,
                  y: resource.y,
                  variant: resource.variant,
                  scale: MapStorage.scaleOrUndefined(resource.scale),
              });
          }
          else if (resource instanceof Tree) {
              map.push({
                  type: 'tree',
                  x: resource.x,
                  y: resource.y,
                  variant: resource.variant,
                  scale: MapStorage.scaleOrUndefined(resource.scale),
              });
          }
        });

        Floor.grass.forEach(item => {
            map.push({
                type: 'grass',
                id: item.id,
                x: item.x,
                y: item.y,
                variant: item.variant,
                scale: MapStorage.scaleOrUndefined(item.scale),
                below: item.isBelowGround || undefined,
            });
        });

        Animals.all.forEach(animal => {
            if (animal instanceof Wolf) {
                map.push({ type: 'wolf', x: animal.x, y: animal.y, radius: animal.radius, scale: MapStorage.scaleOrUndefined(animal.scale) });
            }
            if (animal instanceof Hare) {
                map.push({ type: 'hare', x: animal.x, y: animal.y, radius: animal.radius, scale: MapStorage.scaleOrUndefined(animal.scale) });
            }
            if (animal instanceof Deer) {
                map.push({
                    type: 'deer',
                    x: animal.x,
                    y: animal.y,
                    radius: animal.radius,
                    scale: MapStorage.scaleOrUndefined(animal.scale),
                });
            }
        });

        return map;
    }

    static loadSavedToResources(): MapResourceDto[] {
        const map = this.loadSaved();
        this.loadGround(false);
        if (map.length) {
            this.applyMap(map);
        }
        return map;
    }

    static loadWorkingToResources(): MapResourceDto[] {
        const map = this.loadWorking();
        this.loadGround(true);
        if (map.length) {
            this.applyMap(map);
        }
        else {
            Resources.clear();
            Floor.clear();
        }
        return map;
    }

    private static spawnResource(item: MapResourceDto): void {
        const scale = ObjectScale.clamp(item.scale ?? 1);
        switch (item.type) {
            case 'tree': {
                Tree.init();
                const tree = new Tree(item.x, item.y, item.variant ?? 0);
                tree.scale = scale;
                Resources.AddResource(tree);
                break;
            }

            case 'fruit_tree': {
                FruitTree.init();
                const fruitTree = new FruitTree(item.x, item.y);
                fruitTree.scale = scale;
                Resources.AddResource(fruitTree);
                break;
            }

            case 'bush': {
                Bush.init();
                const bush = new Bush(item.x, item.y, item.variant ?? 0);
                bush.scale = scale;
                Resources.AddResource(bush);
                break;
            }

            case 'grass': {
                Grass.init();
                const grass = new Grass(item.x, item.y, item.variant ?? 0, item.id);
                grass.scale = scale;
                grass.isBelowGround = item.below === true;
                Floor.addGrass(grass);
                break;
            }

            case 'deer': {
                Deer.init();
                const deer = new Deer(item.x, item.y, item.radius ?? Deer.DEFAULT_RADIUS);
                deer.scale = scale;
                Animals.add(deer);
                break;
            }

            case 'wolf': {
                Wolf.init();
                const wolf = new Wolf(item.x, item.y, item.radius ?? Wolf.DEFAULT_RADIUS);
                wolf.scale = scale;
                Animals.add(wolf);
                break;
            }

            case 'hare': {
                Hare.init();
                const hare = new Hare(item.x, item.y, item.radius ?? Hare.DEFAULT_RADIUS);
                hare.scale = scale;
                Animals.add(hare);
                break;
            }
        }
    }

    private static scaleOrUndefined(scale: number): number | undefined {
        return scale >= ObjectScale.MAX ? undefined : Math.round(scale * 1000) / 1000;
    }

    private static normalize(raw: any): MapResourceDto | null {
        if (!raw || typeof raw !== 'object') {
            return null;
        }

		if (raw.type !== 'tree' && raw.type !== 'fruit_tree' && raw.type !== 'bush' && raw.type !== 'grass' && raw.type !== 'deer' && raw.type !== 'hare' && raw.type !== 'wolf') {
            return null;
        }

        const x = Number(raw.x);
        const y = Number(raw.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return null;
        }


        const variant = Number(raw.variant);
        const radius = Number(raw.radius);
        const scale = Number(raw.scale);
        const id = typeof raw.id === 'string' ? raw.id : undefined;

        return {
            type: raw.type,
            id,
            x,
            y,
            variant: Number.isFinite(variant) ? variant : 0,
            radius: Number.isFinite(radius) ? radius : undefined,
            scale: Number.isFinite(scale) ? ObjectScale.clamp(scale) : undefined,
            below: raw.below === true ? true : undefined,
        };
    }

    private static safeRead(key: string): MapResourceDto[] {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) {
                return [];
            }
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
                return [];
            }

            const result: MapResourceDto[] = [];
            parsed.forEach(item => {
                const normalized = this.normalize(item);
                if (normalized) {
                    result.push(normalized);
                }
            });

            return result;
        }
        catch (error) {
            console.error('MapStorage.safeRead error', error);
            return [];
        }
    }

    private static safeWrite(key: string, map: MapResourceDto[]): void {
        try {
            localStorage.setItem(key, JSON.stringify(map));
        }
        catch (error) {
            console.error('MapStorage.safeWrite error', error);
        }
    }
}
