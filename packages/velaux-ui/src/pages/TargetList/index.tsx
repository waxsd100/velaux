import { Pagination, Button } from '@alifd/next';
import { projectChanged, scopedTo } from '../../utils/currentProject';
import { connect } from 'dva';
import React from 'react';

import { If } from '../../components/If';
import { ListTitle } from '../../components/ListTitle';
import Permission from '../../components/Permission';
import { Translation } from '../../components/Translation';
import UnusedDevNamespacesBar from '../../components/UnusedDevNamespacesBar';
import type { Cluster, Target, LoginUserInfo } from '@velaux/data';
import { locale } from '../../utils/locale';

import TableList from './components/List';
import TargetDialog from './components/TargetDialog';

import './index.less';

type Props = {
  targets?: Target[];
  total?: number;
  currentProject?: { current: string; resolved: boolean };
  clusterList?: Cluster[];
  dispatch: ({}) => void;
  userInfo?: LoginUserInfo;
};

type State = {
  page: number;
  pageSize: number;
  query: string;
  showAddTarget: boolean;
  editTargetName: string;
  visibleDelivery: boolean;
  isEdit: boolean;
  targetItem?: Target;
  nsRefreshKey: number;
};

@connect((store: any) => {
  return { ...store.target, ...store.clusters, ...store.user, currentProject: store.currentProject };
})
class TargetList extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      query: '',
      page: 1,
      pageSize: 5,
      showAddTarget: false,
      editTargetName: '',
      visibleDelivery: false,
      isEdit: false,
      nsRefreshKey: 0,
    };
  }

  componentDidMount() {
    this.getTargetList();
    this.getClusterList();
  }

  componentDidUpdate(prev: Props) {
    if (projectChanged(prev.currentProject, this.props.currentProject)) {
      this.getTargetList();
    }
  }

  // getTargetList lists the picked project's, or every project's for all of them.
  getTargetList = async () => {
    if (!this.props.currentProject?.resolved) {
      return;
    }
    const { page, pageSize, query } = this.state;
    this.props.dispatch({
      type: 'target/listTargets',
      payload: {
        query,
        page,
        pageSize,
        project: this.props.currentProject.current,
      },
    });
  };

  getClusterList = async () => {
    this.props.dispatch({
      type: 'clusters/getClusterList',
    });
  };

  updateTargetList = () => {
    this.setState(
      (prev) => ({
        query: '',
        page: 0,
        pageSize: 10,
        nsRefreshKey: prev.nsRefreshKey + 1,
      }),
      () => {
        this.getTargetList();
      }
    );
  };

  changeISEdit = (isEdit: boolean, record: Target) => {
    this.setState({
      isEdit,
      visibleDelivery: true,
      targetItem: record,
    });
  };

  onClose = () => {
    this.setState({ visibleDelivery: false, isEdit: false });
  };

  onOk = () => {
    this.getTargetList();
    this.setState((prev) => ({
      isEdit: false,
      nsRefreshKey: prev.nsRefreshKey + 1,
    }));
  };

  handleChange = (page: number) => {
    this.setState(
      {
        page,
      },
      () => {
        this.getTargetList();
      }
    );
  };

  render() {
    const { clusterList, targets, total, userInfo } = this.props;
    const { visibleDelivery, isEdit, targetItem, nsRefreshKey } = this.state;
    return (
      <div>
        <ListTitle
          title="Targets"
          subTitle="Define the targets that applications would deliver to"
          extButtons={[
            <Permission key={'new-target'} request={{ resource: 'target:*', action: 'create' }} project={''}>
              <Button
                type="primary"
                onClick={() => {
                  this.setState({ visibleDelivery: true, targetItem: undefined });
                }}
              >
                <Translation>New Target</Translation>
              </Button>
            </Permission>,
          ]}
        />

        <UnusedDevNamespacesBar userInfo={userInfo} refreshTrigger={nsRefreshKey} />

        <TableList
          list={scopedTo<Target>(targets, this.props.currentProject, (t: Target) => t.project?.name)}
          userInfo={userInfo}
          updateTargetList={this.updateTargetList}
          changeISEdit={(is: boolean, record: Target) => {
            this.changeISEdit(is, record);
          }}
        />

        <Pagination
          className="delivery-target-pagination"
          total={total}
          locale={locale().Pagination}
          size="medium"
          pageSize={this.state.pageSize}
          current={this.state.page}
          onChange={this.handleChange}
        />

        <If condition={visibleDelivery}>
          <TargetDialog
            visible={visibleDelivery}
            clusterList={clusterList || []}
            isEdit={isEdit}
            targetItem={targetItem}
            onClose={this.onClose}
            onOK={this.onOk}
          />
        </If>
      </div>
    );
  }
}

export default TargetList;
