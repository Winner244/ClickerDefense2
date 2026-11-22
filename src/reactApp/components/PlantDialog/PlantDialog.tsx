import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { PlantInfo } from '../../../gameApp/gamer/PlantInfo';
import { Planting, PlantType } from '../../../gameApp/resources/Planting';
import { Science } from '../../../gameApp/gameSystems/Science';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';

import s from '../CreatureDialog/CreatureDialog.module.scss';
import p from './PlantDialog.module.scss';

type Props = SettingsStore.SettingsState;

type State = {
    target: PlantType | null;
};

/** Окно дерева/куста (ПКМ по растению): описание, цена посадки, «Изучить» / «Забыть» */
class PlantDialog extends React.Component<Props, State> {
    state: State = { target: PlantInfo.target };

    private unsubscribe: (() => void)[] = [];

    componentDidMount() {
        this.unsubscribe = [
            PlantInfo.subscribe(() => this.setState({ target: PlantInfo.target })),
            Planting.subscribeKnown(() => this.forceUpdate()),
            Science.subscribe(() => this.forceUpdate()),
        ];
    }

    componentWillUnmount() {
        this.unsubscribe.forEach(u => u());
    }

    private close = () => PlantInfo.close();

    private learn(type: PlantType) {
        Planting.learn(type);
        this.close();
    }

    private forget(type: PlantType) {
        Planting.forget(type);
        this.close();
    }

    private renderAction(type: PlantType) {
        const lang = this.props.language.PlantInfo;
        if (!Science.has('herbalism')) {
            return <div className={clsx(s.dialog__text, s.dialog__hint)}>{lang.NeedHerbalismHint}</div>;
        }
        if (Planting.isKnown(type)) {
            return (
                <button className={s.dialog__textButton} title={lang.ForgetHint} onClick={() => this.forget(type)}>
                    {lang.ForgetLabel}
                </button>
            );
        }
        return (
            <button className={s.dialog__textButton} onClick={() => this.learn(type)}>
                {lang.LearnLabel}
            </button>
        );
    }

    render() {
        const target = this.state.target;
        if (!target) {
            return null;
        }
        const lang = this.props.language.PlantInfo;
        const nameKey = Planting.nameKey(target);
        const resLang = this.props.language.BuildingsSettings;
        const cost = [
            { img: woodImg, label: resLang.WoodLabel, amount: target.cost.wood ?? 0 },
            { img: foodImg, label: resLang.FoodLabel, amount: target.cost.food ?? 0 },
        ].filter(c => c.amount > 0);

        return (
            <div className="noselect">
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && this.close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={this.close} aria-label={this.props.language.CreatureInfo.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            <img className={clsx(s.dialog__image, 'nodrag')} src={target.imageUrl} alt="" />
                            <div className={s.dialog__info}>
                                <div className={s.dialog__title}>{this.props.language.ActionsPanel.Plants[nameKey]}</div>
                                <div className={s.dialog__text}>{lang.Descriptions[nameKey]}</div>
                                <div className={s.dialog__stats}>
                                    <div className={clsx(s.dialog__stat, p.cost)}>
                                        {lang.PlantCostLabel}:
                                        {cost.map(c => (
                                            <span key={c.img} className={p.cost__item}>
                                                <img className={clsx(p.cost__icon, 'nodrag')} src={c.img} alt={c.label} />
                                                <b>{c.amount}</b>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className={s.dialog__tame}>{this.renderAction(target)}</div>
                    </div>
                </div>
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(PlantDialog);
