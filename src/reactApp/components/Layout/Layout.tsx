import * as React from 'react';

import { RouteComponentProps, withRouter } from 'react-router-dom';

import Menu from "../Menu/Menu";
import GameDisplay from "../GameDisplay/GameDisplay";

export interface Props extends RouteComponentProps {
    children?: React.ReactNode;
}

class Layout extends React.Component<Props, {}> {
    public render() {
        const hideTopHeader = this.props.location.pathname === '/editMap';
        return <div>
            <GameDisplay hideTopHeader={hideTopHeader} />
            {this.props.children}
            <Menu />
        </div>;
    }
}

export default withRouter(Layout);

