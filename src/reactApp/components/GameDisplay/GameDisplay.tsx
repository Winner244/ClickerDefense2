import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import { Game } from '../../../gameApp/gameSystems/Game';
import { Gamer } from '../../../gameApp/gamer/Gamer';
import { Units } from '../../../gameApp/units/Units';

import * as SettingsStore from '../../store/SettingsStore';

import s from './GameDisplay.module.scss';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import stoneImg from '../../../assets/img/resources/stone/stone1.png';
import populationImg from '../../../assets/img/units/villager/initial.png';
import { Menu } from '../Menu/Menu';
import ActionsPanel from '../ActionsPanel/ActionsPanel';
import BuildingDialog from '../BuildingDialog/BuildingDialog';
import CreatureDialog from '../CreatureDialog/CreatureDialog';
import PlantDialog from '../PlantDialog/PlantDialog';
import HeroDialogs from '../HeroDialogs/HeroDialogs';
import MapMoveHint from '../MapMoveHint/MapMoveHint';
import DayNightIndicator from '../DayNightIndicator/DayNightIndicator';
import GameLog from '../GameLog/GameLog';
import DevPanel from '../DevPanel/DevPanel';

type OwnProps = {
    hideTopHeader?: boolean;
};

type Props = SettingsStore.SettingsState & OwnProps;

type State = {
    woodCount: number;
    stoneCount: number;
    foodCount: number;
    populationCount: number;
    isTimePaused: boolean;
    canUndoOrder: boolean;
};

class GameDisplay extends React.Component<Props, State> {

    private canvas: React.RefObject<HTMLCanvasElement>;
    private backgroundCanvas: React.RefObject<HTMLCanvasElement>;
    private canvasStack: React.RefObject<HTMLDivElement>;
    private unsubscribeWoodCount?: () => void;
    private unsubscribeFoodCount?: () => void;
    private unsubscribeStoneCount?: () => void;
    private unsubscribePopulationCount?: () => void;
    private unsubscribeTimePause?: () => void;
    private unsubscribeUnits?: () => void;
    private boundOnResize?: () => void;

    constructor(props: any) {
        super(props);

        this.canvas = React.createRef();
        this.backgroundCanvas = React.createRef();
        this.canvasStack = React.createRef();

        this.state = {
            woodCount: Gamer.woodCount.value,
            stoneCount: Gamer.stoneCount.value,
            foodCount: Gamer.foodCount.value,
            populationCount: Gamer.populationCount.value,
            isTimePaused: Game.isTimePaused,
            canUndoOrder: Units.canUndoOrder,
        };
    }

    componentDidMount() {
        if (this.canvas.current != null) {
            this.canvas.current.oncontextmenu = () => false;
        }

		if (this.backgroundCanvas.current != null) {
			this.backgroundCanvas.current.oncontextmenu = () => false;
		}

        this.unsubscribeWoodCount = Gamer.woodCount.subscribe((woodCount) => {
            this.setState({ woodCount });
        });

        this.unsubscribeStoneCount = Gamer.stoneCount.subscribe((stoneCount) => {
            this.setState({ stoneCount });
        });

        this.unsubscribeFoodCount = Gamer.foodCount.subscribe((foodCount) => {
            this.setState({ foodCount });
        });

        this.unsubscribePopulationCount = Gamer.populationCount.subscribe((populationCount) => {
            this.setState({ populationCount });
        });

        this.unsubscribeTimePause = Game.subscribeTimePause((isTimePaused) => {
            this.setState({ isTimePaused });
        });

        this.unsubscribeUnits = Units.subscribe(() => {
            if (this.state.canUndoOrder !== Units.canUndoOrder) {
                this.setState({ canUndoOrder: Units.canUndoOrder });
            }
        });

        this.applyCanvasSize();
        this.boundOnResize = () => this.applyCanvasSize();
        window.addEventListener('resize', this.boundOnResize, { passive: true });

        Game.init(
            this.canvas.current || new HTMLCanvasElement(),
            this.backgroundCanvas.current,
            true,
            !!this.props.hideTopHeader, //песочница и редактор карты — свой мир, без сохранения игры
        );
        // Игра стартует сразу, без меню
        Game.continue();

        // Меню открывается только вручную (кнопка «Меню»), при уходе со вкладки не открываем.
    }

    componentWillUnmount() {
        this.unsubscribeWoodCount?.();
        this.unsubscribeFoodCount?.();
        this.unsubscribeStoneCount?.();
        this.unsubscribePopulationCount?.();
        this.unsubscribeTimePause?.();
        this.unsubscribeUnits?.();
        Game.setTimePaused(false);

        if (this.boundOnResize) {
            window.removeEventListener('resize', this.boundOnResize);
        }
    }

    private applyCanvasSize(): void {
        const canvas = this.canvas.current;
		const bgCanvas = this.backgroundCanvas.current;
		const stack = this.canvasStack.current;
        if (!canvas) {
            return;
        }

        // Fill the whole viewport: the top header is a semi-transparent overlay above the canvas.
        const cssHeight = Math.max(1, window.innerHeight);

        if (stack) {
            stack.style.height = `${cssHeight}px`;
        }

        [canvas, bgCanvas].forEach(c => {
            if (!c) {
                return;
            }
            c.style.width = '100%';
            c.style.height = `${cssHeight}px`;
        });

        // Match internal resolution to displayed CSS size (avoids stretching).
		const rect = (stack || canvas).getBoundingClientRect();
        const nextWidth = Math.max(1, Math.floor(rect.width));
        const nextHeight = Math.max(1, Math.floor(rect.height));

        if (canvas.width !== nextWidth) {
            canvas.width = nextWidth;
        }
        if (canvas.height !== nextHeight) {
            canvas.height = nextHeight;
        }

        if (bgCanvas) {
            if (bgCanvas.width !== nextWidth) {
                bgCanvas.width = nextWidth;
            }
            if (bgCanvas.height !== nextHeight) {
                bgCanvas.height = nextHeight;
            }
        }
    }

    onMenuClick() {
        if (Game.isPaused) {
            Game.continue();
            Menu.hide();
        }
        else {
            Game.pause();
        }
    }

    private renderResource(img: string, alt: string, value: number) {
        return (
            <div className={s.gameDisplay__resource} title={alt}>
                <img className={clsx(s.gameDisplay__resourceIcon, 'nodrag')} src={img} alt={alt} />
                <span className={s.gameDisplay__resourceValue}>{value ?? 0}</span>
            </div>
        );
    }

    render() {
        return <>
            {this.props.hideTopHeader ? null : (
                <div id='topHeader' className={s.gameDisplay__header}>
                    <div className={clsx(s.gameDisplay__resources, 'noselect')}>
                        <div className={s.gameDisplay__group}>
                            {this.renderResource(populationImg, this.props.language.TopHeader.PopulationLabel, this.state.populationCount)}
                        </div>
                        <div className={s.gameDisplay__group}>
                            {this.renderResource(woodImg, this.props.language.TopHeader.WoodLabel, this.state.woodCount)}
                            {this.renderResource(stoneImg, this.props.language.TopHeader.StoneLabel, this.state.stoneCount)}
                            {this.renderResource(foodImg, this.props.language.TopHeader.FoodLabel, this.state.foodCount)}
                        </div>
                    </div>

                    <DayNightIndicator />

                    <button 
                        className={s.gameDisplay__menuButton} 
                        onClick={this.onMenuClick}
                    >
                        {this.props.language.TopHeader.MenuButtonLabel}
                    </button>
                </div>
            )}
            {this.props.hideTopHeader ? (
                <div className={s.gameDisplay__standaloneIndicator}>
                    <DayNightIndicator isStandalone />
                </div>
            ) : null}
            {this.props.hideTopHeader ? null : <ActionsPanel />}
            {this.props.hideTopHeader ? null : <BuildingDialog />}
            {this.props.hideTopHeader ? null : <CreatureDialog />}
            {this.props.hideTopHeader ? null : <PlantDialog />}
            {this.props.hideTopHeader ? null : <HeroDialogs />}
            {this.props.hideTopHeader ? null : <MapMoveHint />}
            {this.props.hideTopHeader ? null : <GameLog />}
            {this.props.hideTopHeader ? null : <DevPanel />}
            {!this.props.hideTopHeader && this.state.isTimePaused ? (
                <div className={clsx(s.gameDisplay__timePause, 'noselect')}>
                    <div className={s.gameDisplay__timePauseLabel}>
                        {this.props.language.TopHeader.TimePauseLabel}
                    </div>
                    <button
                        className={s.gameDisplay__undoOrderButton}
                        disabled={!this.state.canUndoOrder}
                        onClick={() => Units.undoOrder()}
                    >
                        {this.props.language.TopHeader.UndoOrderButton}
                    </button>
                </div>
            ) : null}
            <div className={s.gameDisplay__canvasStack} ref={this.canvasStack}>
                <canvas className={s.gameDisplay__backgroundCanvas} ref={this.backgroundCanvas}></canvas>
                <canvas className={s.gameDisplay__canvas} ref={this.canvas}></canvas>
            </div>
        </>
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(GameDisplay);
