import 'package:material_ui/material_ui.dart';

/// Shared window-size breakpoints based on available constraints/window width.
class ResponsiveBreakpoints {
  ResponsiveBreakpoints._();

  static const double compact = 360.0;
  static const double medium = 600.0;
  static const double maxContentWidth = 840.0;

  static bool isCompact(BuildContext context) =>
      MediaQuery.sizeOf(context).width < compact;

  static bool isWide(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= medium;
}

/// Constrains wide viewports to a comfortable reading/POS width while staying
/// edge-to-edge on standard and compact phones.
class ResponsiveCenter extends StatelessWidget {
  const ResponsiveCenter({
    super.key,
    required this.child,
    this.maxWidth = ResponsiveBreakpoints.maxContentWidth,
  });

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}

