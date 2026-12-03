import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, AppCard } from '../../../../shared/components';
import { theme } from '../../../../core/theme';
import { Ionicons } from '@expo/vector-icons';
import { statusLabel } from '../../../cultivation/domain/sessionWorkflow';
import type { SpawnProgressEntry, CustomerSession } from '../../domain/entities/Order';

interface SpawnProgressDetailProps {
  session: CustomerSession;
  history: SpawnProgressEntry[];
}

const conditionLabels: Record<string, string> = {
  NORMAL: 'Bình thường, phát triển ổn định',
  GOOD: 'Phát triển tốt',
  OPTIMAL: 'Tối ưu',
  WARNING: 'Cần theo dõi thêm',
  ABNORMAL: 'Bất thường, cần can thiệp',
  POOR: 'Kém phát triển',
};

function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return dateString;
  }
}

export const SpawnProgressDetail: React.FC<SpawnProgressDetailProps> = ({
  session,
  history,
}) => {
  if (!history || history.length === 0) {
    return (
      <AppText variant="bodySmall" color={theme.colors.text.secondary}>
        Chưa có dữ liệu báo cáo phôi.
      </AppText>
    );
  }

  // Filter only 4 spawn stages before tray assignment: SPAWN_PENDING, SPAWN_RESTING, MYCELIAL_DEVELOPMENT, THERMAL_SHOCK
  const spawnStages = ['SPAWN_PENDING', 'SPAWN_RESTING', 'MYCELIAL_DEVELOPMENT', 'THERMAL_SHOCK'];
  const filteredHistory = history.filter((entry) => spawnStages.includes(entry.stage));

  if (filteredHistory.length === 0) {
    return (
      <AppText variant="bodySmall" color={theme.colors.text.secondary}>
        Chưa có báo cáo phôi trong 4 giai đoạn đầu.
      </AppText>
    );
  }

  return (
    <View style={styles.container}>
      {/* THÔNG TIN GIỐNG NẤM & QUY MÔ */}
      <AppCard elevation="none" style={styles.sectionCard}>
        <View style={styles.sectionTitleRow}>
          <Ionicons name="leaf-outline" size={18} color={theme.colors.primary[600]} />
          <AppText variant="label" weight="bold">THÔNG TIN GIỐNG NẤM & QUY MÔ</AppText>
        </View>
        <View style={styles.infoGrid}>
          <View style={styles.gridColumn}>
            <AppText variant="caption" color={theme.colors.text.muted}>Giống nấm</AppText>
            <AppText variant="bodySmall" weight="bold">{session.mushroom_name}</AppText>
          </View>
          <View style={styles.gridColumn}>
            <AppText variant="caption" color={theme.colors.text.muted}>Quy mô nuôi trồng</AppText>
            <AppText variant="bodySmall" weight="bold">{session.tray_quantity} khay</AppText>
          </View>
        </View>
      </AppCard>

      {/* KIỂM TRA PHÔI THEO PHIÊN */}
      <AppCard elevation="none" style={styles.sectionCard}>
        <View style={styles.sectionTitleRow}>
          <Ionicons name="flask-outline" size={18} color="#0284C7" />
          <AppText variant="label" weight="bold" color="#0369A1">
            KIỂM TRA PHÔI THEO PHIÊN
          </AppText>
        </View>
        <AppText variant="caption" color={theme.colors.text.muted} style={styles.sectionDescription}>
          Thông tin phôi được áp dụng chung cho cả phiên nuôi trồng.
        </AppText>

        {filteredHistory.length > 0 ? (
          <View style={styles.timelineContainer}>
            {filteredHistory.map((item, index) => {
              const isLatest = index === filteredHistory.length - 1;
              return (
                <View key={`${item.progress_id}-${index}`} style={styles.timelineItem}>
                  <View style={styles.timelineDotLine}>
                    <View style={[styles.timelineDot, isLatest && styles.timelineDotLatest]} />
                    {index < filteredHistory.length - 1 ? <View style={styles.timelineLine} /> : null}
                  </View>
                  <View style={styles.timelineContent}>
                    <View style={styles.timelineHeader}>
                      <AppText
                        variant="bodySmall"
                        weight="bold"
                        color={isLatest ? theme.colors.primary[700] : theme.colors.text.primary}
                      >
                        {statusLabel(item.stage)}
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.muted}>
                        {formatDate(item.timestamp)}
                      </AppText>
                    </View>
                    <AppText variant="caption" color={theme.colors.text.secondary}>
                      Tình trạng: <AppText variant="caption" weight="medium">
                        {conditionLabels[item.condition as keyof typeof conditionLabels] ?? item.condition ?? 'Chưa ghi nhận'}
                      </AppText>
                    </AppText>
                    {item.description ? (
                      <AppText variant="caption" color={theme.colors.text.muted}>
                        {item.description}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <AppText variant="caption" color={theme.colors.text.muted}>
            Chưa có lịch sử cập nhật báo cáo phôi nào được ghi nhận.
          </AppText>
        )}
      </AppCard>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.lg,
  },
  sectionCard: {
    backgroundColor: theme.colors.background.paper,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    paddingBottom: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border.default,
  },
  sectionDescription: {
    marginBottom: theme.spacing.md,
  },
  infoGrid: {
    gap: theme.spacing.md,
  },
  gridColumn: {
    gap: theme.spacing.xs,
  },
  timelineContainer: {
    marginTop: theme.spacing.md,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  timelineDotLine: {
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingTop: theme.spacing.xs,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: theme.colors.primary[200],
  },
  timelineDotLatest: {
    backgroundColor: theme.colors.primary[500],
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: theme.colors.primary[200],
  },
  timelineContent: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  timelineHeader: {
    gap: theme.spacing.xs,
  },
});
