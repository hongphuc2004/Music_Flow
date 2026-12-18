import 'package:flutter/material.dart';
import '../../../core/services/language_service.dart';
import '../../../core/theme/app_theme.dart';

class ProfileSummary extends StatelessWidget {
  final String name;
  final String email;
  final String avatarUrl;
  final String? plan;
  final VoidCallback onEdit;
  const ProfileSummary({
    super.key,
    required this.name,
    required this.email,
    required this.avatarUrl,
    this.plan,
    required this.onEdit,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    final display = name.trim().isEmpty
        ? l.tr('settings.defaultUser')
        : name.trim();
    final fallback = Center(
      child: Text(
        display.characters.first.toUpperCase(),
        style: const TextStyle(
          color: Colors.white,
          fontSize: 24,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
    return Material(
      clipBehavior: Clip.antiAlias,
      borderRadius: BorderRadius.circular(24),
      child: Ink(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            colors: [Color(0xff392b78), Color(0xff26224c), Color(0xff145665)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: InkWell(
          onTap: onEdit,
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 66,
                      height: 66,
                      padding: const EdgeInsets.all(2),
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(
                          colors: [Color(0xffe3daff), AppColors.secondary],
                        ),
                      ),
                      child: ClipOval(
                        child: ColoredBox(
                          color: AppColors.primary,
                          child: avatarUrl.trim().isEmpty
                              ? fallback
                              : Image.network(
                                  avatarUrl.trim(),
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, _, _) => fallback,
                                ),
                        ),
                      ),
                    ),
                    const Spacer(),
                    if (plan != null)
                      Flexible(
                        child: Text(
                          plan!,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Color(0xffffdf91),
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    const SizedBox(width: 6),
                    IconButton.filled(
                      tooltip: l.text('Chỉnh sửa hồ sơ', 'Edit profile'),
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.white12,
                        foregroundColor: Colors.white,
                      ),
                      onPressed: onEdit,
                      icon: const Icon(Icons.edit_outlined, size: 20),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  display,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    height: 1.15,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  email,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white70, fontSize: 13),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class AppearancePicker extends StatelessWidget {
  final bool dark;
  final ValueChanged<bool> onChanged;
  const AppearancePicker({
    super.key,
    required this.dark,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final l = LanguageService();
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Row(
        spacing: 10,
        children: [
          for (final night in [false, true])
            Expanded(
              child: Semantics(
                selected: night == dark,
                button: true,
                child: Material(
                  color: night
                      ? AppColors.darkBackground
                      : AppColors.lightBackground,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: BorderSide(
                      color: night == dark
                          ? AppColors.primary
                          : Theme.of(context).dividerColor,
                      width: 2,
                    ),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => onChanged(night),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(
                                night
                                    ? Icons.nightlight_round
                                    : Icons.wb_sunny_rounded,
                                color: night
                                    ? const Color(0xffbcb6ff)
                                    : const Color(0xffb45d00),
                              ),
                              const Spacer(),
                              AnimatedSwitcher(
                                duration:
                                    MediaQuery.disableAnimationsOf(context)
                                    ? Duration.zero
                                    : AppDurations.hover,
                                child: Icon(
                                  night == dark
                                      ? Icons.check_circle
                                      : Icons.circle_outlined,
                                  key: ValueKey(night == dark),
                                  color: night == dark
                                      ? AppColors.primary
                                      : Colors.grey,
                                  size: 18,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Text(
                            night
                                ? l.text('Tối', 'Dark')
                                : l.text('Sáng', 'Light'),
                            style: TextStyle(
                              color: night
                                  ? Colors.white
                                  : AppColors.lightTextPrimary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
