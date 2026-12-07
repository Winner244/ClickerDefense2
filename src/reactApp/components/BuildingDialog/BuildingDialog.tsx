import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { Buildings } from '../../../gameApp/buildings/Buildings';
import { Building } from '../../../gameApp/buildings/Building';
import { BuildingSettings } from '../../../gameApp/buildings/BuildingSettings';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import populationImg from '../../../assets/img/units/villager/initial.png';

import s from './BuildingDialog.module.scss';

type Props = SettingsStore.SettingsState;

type State = {
    building: Building | null;
    isConfirmOpen: boolean;
};

/** Иконка корзины (снос) */
const TrashIcon = () => (
    <svg viewBox="0 0 64 64" className={s.dialog__icon} aria-hidden="true">
        <path d="M24 6 H40 V11 H54 V18 H10 V11 H24 Z" />
        <path d="M14 22 H50 L46 58 H18 Z M24 28 V52 H29 V28 Z M35 28 V52 H40 V28 Z" fillRule="evenodd" />
    </svg>
);

/** Иконка стрелок в 4 стороны (перенос) */
const MoveIcon = () => (
    <svg viewBox="0 0 64 64" className={s.dialog__icon} aria-hidden="true">
        <path d="M32 3 L43 15 H35.5 V28.5 H49 V21 L61 32 L49 43 V35.5 H35.5 V49 H43 L32 61 L21 49 H28.5 V35.5 H15 V43 L3 32 L15 21 V28.5 H28.5 V15 H21 Z" />
    </svg>
);

/** Окно строения: описание, снос (с подтверждением) и перенос */
class BuildingDialog extends React.Component<Props, State> {
    state: State = { building: Buildings.selected, isConfirmOpen: false };

    private unsubscribe?: () => void;

    componentDidMount() {
        this.unsubscribe = Buildings.subscribe(() => {
            if (Buildings.selected !== this.state.building) {
                this.setState({ building: Buildings.selected, isConfirmOpen: false });
            }
        });
    }

    componentWillUnmount() {
        this.unsubscribe?.();
    }

    private close = () => Buildings.select(null);

    private onMove = () => {
        const building = this.state.building;
        if (building) {
            Buildings.select(null);
            Buildings.startMoving(building);
        }
    };

    private onDemolishConfirmed = () => {
        if (this.state.building) {
            Buildings.demolish(this.state.building);
        }
    };

    private renderConfirm(building: Building, name: string) {
        const lang = this.props.language.BuildingDialog;
        const resLang = this.props.language.BuildingsSettings;
        const refund = Buildings.getRefund(building.type);
        const population = BuildingSettings.get(building.type).gives.population ?? 0;
        const refundItems = [
            { img: woodImg, label: resLang.WoodLabel, amount: refund.wood ?? 0 },
            { img: foodImg, label: resLang.FoodLabel, amount: refund.food ?? 0 },
        ].filter(x => x.amount > 0);

        return (
            <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && this.setState({ isConfirmOpen: false })}>
                <div className={clsx(s.dialog, s.dialog_confirm)}>
                    <div className={s.dialog__title}>{lang.ConfirmTitle}</div>
                    <div className={s.dialog__text}>{lang.ConfirmText.replace('{name}', name)}</div>
                    <div className={s.dialog__list}>
                        <div className={s.dialog__listTitle}>{lang.RefundLabel}</div>
                        {refundItems.length ? refundItems.map(r => (
                            <div key={r.img} className={s.dialog__listRow}>
                                <img className={clsx(s.dialog__resIcon, 'nodrag')} src={r.img} alt="" />
                                {r.label}: <b className={s.dialog__plus}>+{r.amount}</b>
                            </div>
                        )) : <div className={s.dialog__listRow}>—</div>}
                        {population > 0 && (
                            <div className={s.dialog__listRow}>
                                <img className={clsx(s.dialog__resIcon, 'nodrag')} src={populationImg} alt="" />
                                {resLang.PopulationLabel}: <b className={s.dialog__minus}>−{population}</b>
                            </div>
                        )}
                    </div>
                    <div className={s.dialog__confirmButtons}>
                        <button className={clsx(s.dialog__textButton, s.dialog__textButton_danger)} onClick={this.onDemolishConfirmed}>
                            {lang.ConfirmYes}
                        </button>
                        <button className={s.dialog__textButton} onClick={() => this.setState({ isConfirmOpen: false })}>
                            {lang.ConfirmNo}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    render() {
        const building = this.state.building;
        if (!building) {
            return null;
        }

        const lang = this.props.language.BuildingDialog;
        const baseType = building.type.baseType ?? building.type; //повёрнутый частокол — название и картинка от основного
        const name = this.props.language.ActionsPanel.Buildings[baseType.key] ?? baseType.key;
        const description = lang.Descriptions[baseType.key] ?? '';

        return (
            <div className="noselect">
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && this.close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={this.close} aria-label={lang.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            <img className={clsx(s.dialog__image, 'nodrag')} src={baseType.imageUrl} alt="" />
                            <div>
                                <div className={s.dialog__title}>{name}</div>
                                <div className={s.dialog__text}>{description}</div>
                            </div>
                        </div>
                        <div className={s.dialog__actions}>
                            <button
                                className={clsx(s.dialog__iconButton, s.dialog__iconButton_move)}
                                aria-label={lang.MoveLabel}
                                onClick={this.onMove}
                            >
                                <MoveIcon />
                                <span className={s.dialog__tooltip}>{lang.MoveLabel}</span>
                            </button>
                            <button
                                className={clsx(s.dialog__iconButton, s.dialog__iconButton_demolish)}
                                aria-label={lang.DemolishLabel}
                                onClick={() => this.setState({ isConfirmOpen: true })}
                            >
                                <TrashIcon />
                                <span className={s.dialog__tooltip}>{lang.DemolishLabel}</span>
                            </button>
                        </div>
                    </div>
                </div>
                {this.state.isConfirmOpen && this.renderConfirm(building, name)}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(BuildingDialog);
