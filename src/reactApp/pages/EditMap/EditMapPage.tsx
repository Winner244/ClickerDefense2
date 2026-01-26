import * as React from 'react';

import { MapEditor, PaletteSelection, MapEditorUiState } from '../../../gameApp/gameSystems/MapEditor';
import { MapStorage } from '../../../gameApp/resources/MapStorage';
import { Game } from '../../../gameApp/gameSystems/Game';
import { Menu } from '../../components/Menu/Menu';
import { Tree } from '../../../gameApp/resources/mined/Tree';
import { Grass } from '../../../gameApp/floor/Grass';

import './EditMapPage.scss';

import tree1 from '../../../assets/img/resources/tree/tree1.png';
import tree2 from '../../../assets/img/resources/tree/tree2.png';
import tree3 from '../../../assets/img/resources/tree/tree3.png';
import tree4 from '../../../assets/img/resources/tree/tree4.png';
import tree5 from '../../../assets/img/resources/tree/tree5.png';
import tree6 from '../../../assets/img/resources/tree/tree6.png';
import tree7 from '../../../assets/img/resources/tree/tree7.png';

import grass1 from '../../../assets/img/floor/grass1.png';
import grass2 from '../../../assets/img/floor/grass2.png';
import grass3 from '../../../assets/img/floor/grass3.png';
import grass4 from '../../../assets/img/floor/grass4.png';

type State = {
    ui: MapEditorUiState;
    saveStatus: string | null;
    isResourcesOpen: boolean;
    isGrassOpen: boolean;
    isControlsOpen: boolean;
};

const treeVariants = [tree1, tree2, tree3, tree4, tree5, tree6, tree7];
const grassVariants = [grass1, grass2, grass3, grass4];

export default class EditMapPage extends React.Component<{}, State> {
    private unsubscribe?: () => void;
    private saveTimer?: number;

    constructor(props: {}) {
        super(props);

        this.state = {
            ui: { palette: null, hoveredResourceId: null, selectedResourceId: null },
            saveStatus: null,
            isResourcesOpen: true,
            isGrassOpen: true,
            isControlsOpen: true,
        };
    }

    componentDidMount(): void {
        Tree.init();
        Grass.init();
        MapStorage.loadWorkingToResources();
        MapStorage.persistTempFromResources();
        MapEditor.enter();
        Menu.hide();
        Game.continue();

        this.unsubscribe = MapEditor.subscribe(ui => this.setState({ ui }));
    }

    componentWillUnmount(): void {
        if (this.unsubscribe) {
            this.unsubscribe();
        }
        MapEditor.setUiBlocked(false);
        MapEditor.exit();
        MapStorage.persistTempFromResources();
        Game.pause();
        Menu.show();

        if (this.saveTimer) {
            window.clearTimeout(this.saveTimer);
        }
    }

    onSelectTree(variantIndex: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.variant === variantIndex ? null : { type: 'tree', variant: variantIndex };

        MapEditor.setPalette(nextPalette);
    }

    onSelectGrass(variantIndex: number): void {
        const nextPalette: PaletteSelection | null =
            this.state.ui.palette?.type === 'grass' && this.state.ui.palette?.variant === variantIndex
                ? null
                : { type: 'grass', variant: variantIndex };

        MapEditor.setPalette(nextPalette);
    }

    toggleSection(section: 'resources' | 'grass' | 'controls'): void {
        switch (section) {
            case 'resources':
                this.setState({ isResourcesOpen: !this.state.isResourcesOpen });
                return;
            case 'grass':
                this.setState({ isGrassOpen: !this.state.isGrassOpen });
                return;
            case 'controls':
                this.setState({ isControlsOpen: !this.state.isControlsOpen });
                return;
        }
    }

    onSave(): void {
        MapStorage.commitTempToSaved();
        this.setState({ saveStatus: 'Сохранено' });
        if (this.saveTimer) {
            window.clearTimeout(this.saveTimer);
        }
        this.saveTimer = window.setTimeout(() => this.setState({ saveStatus: null }), 2200);
    }

    render(): React.ReactNode {
        return <div className='edit-map'>
            <div className='edit-map__panel' onMouseEnter={() => MapEditor.setUiBlocked(true)} onMouseLeave={() => MapEditor.setUiBlocked(false)}>
                <div className='edit-map__header'>
                    <div className='edit-map__title'>Редактор карты</div>
                    <div className='edit-map__subtitle'>Все действия сохраняются автоматически</div>
                </div>

                <div className='edit-map__section'>
                    <div className='edit-map__sectionTitle' onClick={() => this.toggleSection('resources')}>Ресурсы</div>
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('resources')}>Деревья</div>
                    {this.state.isResourcesOpen ? (
                        <div className='edit-map__items'>
                            {treeVariants.map((src, i) => {
                                const isSelected = this.state.ui.palette?.type === 'tree' && this.state.ui.palette.variant === i;
                                return <button
                                    key={i}
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectTree(i)}
                                    aria-pressed={isSelected}
                                >
                                    <img src={src} alt={'Tree ' + (i + 1)} />
                                    <span className='edit-map__itemLabel'>#{i + 1}</span>
                                </button>;
                            })}
                        </div>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    <div className='edit-map__sectionTitle' onClick={() => this.toggleSection('grass')}>Пол</div>
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('grass')}>Трава</div>
                    {this.state.isGrassOpen ? (
                        <div className='edit-map__items'>
                            {grassVariants.map((src, i) => {
                                const isSelected = this.state.ui.palette?.type === 'grass' && this.state.ui.palette.variant === i;
                                return <button
                                    key={i}
                                    className={'edit-map__itemButton' + (isSelected ? ' edit-map__itemButton--selected' : '')}
                                    onClick={() => this.onSelectGrass(i)}
                                    aria-pressed={isSelected}
                                >
                                    <img src={src} alt={'Grass ' + (i + 1)} />
                                    <span className='edit-map__itemLabel'>#{i + 1}</span>
                                </button>;
                            })}
                        </div>
                    ) : null}
                </div>

                <div className='edit-map__section'>
                    <div className='edit-map__sectionTitle' onClick={() => this.toggleSection('controls')}>Управление</div>
                    <div className='edit-map__sectionSubtitle' onClick={() => this.toggleSection('controls')}>Подсказки</div>
                    {this.state.isControlsOpen ? (
                        <>
                            <div className='edit-map__hint'>
                                ЛКМ — поставить дерево/траву или выделить существующее. Перетаскивайте выделенный объект.
                                <br></br>
                                ПКМ или Esc — сбросить выбор. 
                                <br></br>
                                Delete или кнопка корзины — удалить объект.
                            </div>
                            <button className='edit-map__saveButton' onClick={() => this.onSave()}>Сохранить</button>
                            {this.state.saveStatus
                                ? <div className='edit-map__status'>{this.state.saveStatus}</div>
                                : null}
                        </>
                    ) : (
                        <>
                            <button className='edit-map__saveButton' onClick={() => this.onSave()}>Сохранить</button>
                            {this.state.saveStatus
                                ? <div className='edit-map__status'>{this.state.saveStatus}</div>
                                : null}
                        </>
                    )}
                </div>
            </div>
        </div>;
    }
}
