import {
  createFrontendModule,
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import DeviceHubIcon from '@material-ui/icons/DeviceHub';

/** The fabric pages' route; the sidebar links to it. */
export const fabricsRouteRef = createRouteRef();

/** `/fabrics` and `/fabrics/:fabric`: the fabric list and each fabric's design and cabling. */
export const fabricPage = PageBlueprint.make({
  params: {
    path: '/fabrics',
    routeRef: fabricsRouteRef,
    title: 'Fabrics',
    icon: <DeviceHubIcon fontSize="inherit" />,
    noHeader: true,
    loader: () => import('./fabric/FabricPage').then(m => <m.FabricPages />),
  },
});

/**
 * The Arista AVD pages.
 *
 * @alpha
 */
export const avdPlugin = createFrontendPlugin({
  pluginId: 'avd',
  routes: { fabrics: fabricsRouteRef },
  extensions: [fabricPage],
});

const widget = (
  name: string,
  title: string,
  description: string,
  component: 'FabricsCard' | 'TenantsCard' | 'VrfsCard' | 'DeviceCountsCard',
) =>
  HomePageWidgetBlueprint.make({
    name: name.toLowerCase(),
    params: {
      name,
      title,
      description,
      components: () =>
        import('./home/Cards').then(m => {
          const Content = m[component];
          return { Content: () => <Content /> };
        }),
    },
  });

/**
 * The Arista AVD home page widgets, as a module of the home plugin. The home
 * page layout in app-config.yaml refers to them by name.
 *
 * @alpha
 */
export const avdHomeModule = createFrontendModule({
  pluginId: 'home',
  extensions: [
    widget('AvdFabrics', 'Fabrics', 'The fabrics on the chosen branch', 'FabricsCard'),
    widget('AvdTenants', 'EVPN tenants', 'Tenants, their VNI base and fabrics', 'TenantsCard'),
    widget('AvdVrfs', 'VRFs', 'VRFs, their VNI and tenant', 'VrfsCard'),
    widget('AvdDeviceCounts', 'Devices', 'Fabric devices by role', 'DeviceCountsCard'),
  ],
});

export default avdPlugin;
