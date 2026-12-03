import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';
import '../utils/responsive.dart';
import 'customer_list_screen.dart';
import 'dashboard_screen.dart';
import 'new_order_screen.dart';
import 'order_list_screen.dart';
import 'queue_screen.dart';
import 'settings_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _index = 0;

  // We maintain distinct GlobalKeys to allow refreshing child screens when an order is placed
  final GlobalKey<State<DashboardScreen>> _dashboardKey = GlobalKey();
  final GlobalKey<State<QueueScreen>> _queueKey = GlobalKey();
  final GlobalKey<State<OrderListScreen>> _orderListKey = GlobalKey();

  void _switchToTab(int tabIndex) {
    setState(() => _index = tabIndex.clamp(0, 4));
  }

  Widget _buildBody() {
    switch (_index) {
      case 0:
        return DashboardScreen(
          key: _dashboardKey,
          onNavigateTab: _switchToTab,
        );
      case 1:
        return QueueScreen(
          key: _queueKey,
          onNavigateTab: _switchToTab,
        );
      case 2:
        return OrderListScreen(key: _orderListKey);
      case 3:
        return const CustomerListScreen();
      case 4:
        return const SettingsScreen();
      default:
        return DashboardScreen(
          key: _dashboardKey,
          onNavigateTab: _switchToTab,
        );
    }
  }

  Future<void> openNewOrder() async {
    final created = await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const NewOrderScreen()),
    );
    if (created != null && mounted) {
      setState(() {
        _index = 0; // Return to dashboard
      });
    }
  }

  static const _destinations = [
    NavigationDestination(
      icon: Icon(Icons.dashboard_outlined),
      selectedIcon: Icon(Icons.dashboard_rounded),
      label: 'Beranda',
    ),
    NavigationDestination(
      icon: Icon(Icons.local_laundry_service_outlined),
      selectedIcon: Icon(Icons.local_laundry_service_rounded),
      label: 'Antrean',
    ),
    NavigationDestination(
      icon: Icon(Icons.receipt_long_outlined),
      selectedIcon: Icon(Icons.receipt_long_rounded),
      label: 'Pesanan',
    ),
    NavigationDestination(
      icon: Icon(Icons.people_outline_rounded),
      selectedIcon: Icon(Icons.people_rounded),
      label: 'Pelanggan',
    ),
    NavigationDestination(
      icon: Icon(Icons.tune_rounded),
      selectedIcon: Icon(Icons.settings_rounded),
      label: 'Setelan',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return LayoutBuilder(
      builder: (context, constraints) {
        final isWide = constraints.maxWidth >= ResponsiveBreakpoints.medium;
        final isCompact = constraints.maxWidth < ResponsiveBreakpoints.compact;

        if (isWide) {
          return Scaffold(
            body: Row(
              children: [
                NavigationRail(
                  selectedIndex: _index,
                  onDestinationSelected: _switchToTab,
                  extended: constraints.maxWidth >= 900,
                  labelType: constraints.maxWidth >= 900
                      ? NavigationRailLabelType.none
                      : NavigationRailLabelType.all,
                  backgroundColor:
                      isDark ? AppColors.darkSurface : Colors.white,
                  destinations: const [
                    NavigationRailDestination(
                      icon: Icon(Icons.dashboard_outlined),
                      selectedIcon: Icon(Icons.dashboard_rounded),
                      label: Text('Beranda'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.local_laundry_service_outlined),
                      selectedIcon: Icon(Icons.local_laundry_service_rounded),
                      label: Text('Antrean'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.receipt_long_outlined),
                      selectedIcon: Icon(Icons.receipt_long_rounded),
                      label: Text('Pesanan'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.people_outline_rounded),
                      selectedIcon: Icon(Icons.people_rounded),
                      label: Text('Pelanggan'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.tune_rounded),
                      selectedIcon: Icon(Icons.settings_rounded),
                      label: Text('Setelan'),
                    ),
                  ],
                ),
                VerticalDivider(
                  width: 1,
                  thickness: 1,
                  color: isDark ? AppColors.darkBorder : AppColors.lightBorder,
                ),
                Expanded(child: _buildBody()),
              ],
            ),
          );
        }

        return Scaffold(
          body: _buildBody(),
          bottomNavigationBar: Container(
            decoration: BoxDecoration(
              border: Border(
                top: BorderSide(
                  color: isDark ? AppColors.darkBorder : AppColors.lightBorder,
                  width: 1.2,
                ),
              ),
              boxShadow: [
                BoxShadow(
                  color: isDark
                      ? const Color(0x44000000)
                      : const Color(0x0D1E40AF),
                  blurRadius: 16,
                  offset: const Offset(0, -4),
                ),
              ],
            ),
            child: NavigationBarTheme(
              data: NavigationBarThemeData(
                height: isCompact ? 62 : 68,
                labelTextStyle: WidgetStateProperty.resolveWith((states) {
                  final selected = states.contains(WidgetState.selected);
                  return TextStyle(
                    fontSize: isCompact ? 10 : 11.5,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    overflow: TextOverflow.ellipsis,
                  );
                }),
              ),
              child: NavigationBar(
                selectedIndex: _index,
                onDestinationSelected: _switchToTab,
                destinations: _destinations,
              ),
            ),
          ),
        );
      },
    );
  }
}
