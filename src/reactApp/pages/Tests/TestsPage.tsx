import * as React from 'react';

import { TestMode } from '../../../gameApp/gameSystems/TestMode';

import './TestsPage.scss';

/**
 * Служебная страница /tests: список тестовых ситуаций; клик запускает тест (/tests?run=<key>) —
 * обычная карта, без сохранений игры и без выбора героя (см. TestMode). Текст без локалей — страница отладки.
 */
class TestsPage extends React.Component {
    public render() {
        const scenario = TestMode.scenario;
        // ссылки — с перезагрузкой страницы: тест подменяет localStorage до загрузки модулей игры
        if (scenario) {
            return (
                <div className='tests-page__running noselect'>
                    <span className='tests-page__running-name'>Тест: {scenario.name}</span>
                    <a className='tests-page__button' href={TestMode.url(scenario.key)}>Заново</a>
                    <a className='tests-page__button' href={TestMode.PATH}>Все тесты</a>
                </div>
            );
        }

        return (
            <div className='tests-page'>
                <div className='tests-page__list'>
                    <div className='tests-page__title'>Тесты</div>
                    <div className='tests-page__hint'>Обычная карта, сохранения игры не загружаются и не меняются, героя нет</div>
                    {TestMode.scenarios.map((s, i) => (
                        <a key={s.key} className='tests-page__item' href={TestMode.url(s.key)}>
                            <span className='tests-page__item-name'>{i + 1}. {s.name}</span>
                            <span className='tests-page__item-description'>{s.description}</span>
                        </a>
                    ))}
                </div>
            </div>
        );
    }
}

export default TestsPage;
