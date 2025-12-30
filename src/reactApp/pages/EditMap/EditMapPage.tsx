import * as React from 'react';

import { MapEditor, PaletteSelection, MapEditorUiState } from '../../../gameApp/gameSystems/MapEditor';
import { MapStorage } from '../../../gameApp/resources/MapStorage';
import { Game } from '../../../gameApp/gameSystems/Game';
import { Menu } from '../../components/Menu/Menu';
import { Tree } from '../../../gameApp/resources/mined/Tree';

import './EditMapPage.scss';

import tree1 from '../../../assets/img/resources/tree/tree1.png';
import tree2 from '../../../assets/img/resources/tree/tree2.png';
import tree3 from '../../../assets/img/resources/tree/tree3.png';
import tree4 from '../../../assets/img/resources/tree/tree4.png';
import tree5 from '../../../assets/img/resources/tree/tree5.png';
import tree6 from '../../../assets/img/resources/tree/tree6.png';
import tree7 from '../../../assets/img/resources/tree/tree7.png';

type State = {
    ui: MapEditorUiState;
    saveStatus: string | null;
};

const treeVariants = [tree1, tree2, tree3, tree4, tree5, tree6, tree7];

export default class EditMapPage extends React.Component<{}, State> {
    private unsubscribe?: () => void;
    private saveTimer?: number;

    constructor(props: {}) {
        super(props);

        this.state = {
            ui: { palette: null, hoveredResourceId: null, selectedResourceId: null },
            saveStatus: null,
        };
    }

    componentDidMount(): void {
        Tree.init();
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

    onSave(): void {
        MapStorage.commitTempToSaved();
        this.setState({ saveStatus: 'Сохранено в saved-map' });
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
                    <div className='edit-map__sectionTitle'>Ресурсы</div>
                    <div className='edit-map__sectionSubtitle'>Деревья</div>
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
                </div>

                <div className='edit-map__section'>
                    <div className='edit-map__sectionTitle'>Управление</div>
                    <div className='edit-map__hint'>
                        ЛКМ — поставить дерево или выделить существующее. Перетаскивайте выделенный объект.
                        <br></br>
                        ПКМ или Esc — сбросить выбор. 
                        <br></br>
                        Delete или кнопка корзины — удалить объект.
                    </div>
                    <button className='edit-map__saveButton' onClick={() => this.onSave()}>Сохранить</button>
                    {this.state.saveStatus
                        ? <div className='edit-map__status'>{this.state.saveStatus}</div>
                        : null}
                </div>
            </div>
        </div>;
    }
}
