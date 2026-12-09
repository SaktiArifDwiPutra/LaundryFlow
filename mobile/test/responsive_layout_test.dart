import 'package:laundryflow/models/tenant_workspace.dart';
import 'package:laundryflow/repositories/mock_auth_repository.dart';
import 'package:laundryflow/screens/login_screen.dart';
import 'package:laundryflow/screens/settings_screen.dart';
import 'package:laundryflow/screens/workspace_selection_screen.dart';
import 'package:laundryflow/theme/app_theme.dart';
import 'package:laundryflow/utils/responsive.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Future<void> pumpAtSize(
    WidgetTester tester, {
    required Size size,
    required Widget child,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    final errors = <FlutterErrorDetails>[];
    final prevOnError = FlutterError.onError;
    FlutterError.onError = (details) {
      errors.add(details);
    };
    try {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: child,
        ),
      );
      await tester.pump();
    } finally {
      FlutterError.onError = prevOnError;
    }

    expect(
      errors,
      isEmpty,
      reason: 'Expected zero layout/overflow errors at $size, got: $errors',
    );
  }

  const sampleWorkspace = TenantWorkspace(
    db: 'mock_store_db',
    tenant: 'mock_store_db',
    label: 'Mock Store',
  );

  group('Responsive Layout Tests across Mobile Form Factors', () {
    testWidgets('WorkspaceSelectionScreen renders cleanly on iPhone SE (320x568)',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(320, 568),
        child: WorkspaceSelectionScreen(authRepo: MockAuthRepository()),
      );
      await tester.pumpAndSettle();
      expect(find.byType(WorkspaceSelectionScreen), findsOneWidget);
    });

    testWidgets('LoginScreen renders cleanly on iPhone SE (320x568)',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(320, 568),
        child: const LoginScreen(workspace: sampleWorkspace),
      );
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('LoginScreen renders cleanly on iPhone SE (375x667)',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(375, 667),
        child: const LoginScreen(workspace: sampleWorkspace),
      );
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('LoginScreen renders cleanly on Z Flip narrow (344x882)',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(344, 882),
        child: const LoginScreen(workspace: sampleWorkspace),
      );
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('SettingsScreen renders cleanly on iPhone SE (320x568)',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(320, 568),
        child: const SettingsScreen(),
      );
      expect(find.byType(SettingsScreen), findsOneWidget);
    });

    testWidgets('ResponsiveBreakpoints adapts across phone and wide viewports',
        (tester) async {
      await pumpAtSize(
        tester,
        size: const Size(320, 568),
        child: Builder(
          builder: (context) => Text(
            ResponsiveBreakpoints.isCompact(context) ? 'compact' : 'regular',
          ),
        ),
      );
      expect(find.text('compact'), findsOneWidget);

      await pumpAtSize(
        tester,
        size: const Size(840, 900),
        child: Builder(
          builder: (context) => Text(
            ResponsiveBreakpoints.isWide(context) ? 'wide' : 'narrow',
          ),
        ),
      );
      expect(find.text('wide'), findsOneWidget);
    });
  });
}
