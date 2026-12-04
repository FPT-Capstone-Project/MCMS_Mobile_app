import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, AppCard } from '../../../../shared/components';
import { theme } from '../../../../core/theme';
import { Ionicons } from '@expo/vector-icons';
import { spawnProgressNote } from '../../../cultivation/domain/cultivationNotes';
import {
  isPreCultivationStatus,
  spawnStageLabel,
} from '../../../cultivation/domain/sessionWorkflow';
import type { SpawnProgressEntry, CustomerSession } from '../../domain/entities/Order';
import { CustomerSpawnReports } from './CustomerSpawnReports';
import { CustomerConsultations } from '../../../expert/presentation/CustomerConsultations';

interface SpawnProgressDetailProps {
  session: CustomerSession;
  history: SpawnProgressEntry[];
  mushroomImageUri?: string;
}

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
  mushroomImageUri,
}) => {
  const filteredHistory = history.filter((entry) => isPreCultivationStatus(entry.stage));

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

      <AppCard elevation="none" style={styles.sectionCard}>
        <View style={styles.sectionTitleRow}>
          <Ionicons name="flask-outline" size={18} color="#0284C7" />
          <AppText variant="label" weight="bold" color="#0369A1">
            Kiểm tra phôi trước khi lên khay
          </AppText>
        </View>
        <AppText variant="caption" color={theme.colors.text.muted} style={styles.sectionDescription}>
          Thông tin phôi được áp dụng chung cho cả phiên nuôi trồng.
        </AppText>
        <View style={styles.currentStatus}>
          <AppText variant="caption" color={theme.colors.text.secondary}>
            Trạng thái phiên hiện tại:
          </AppText>
          <AppText variant="caption" weight="bold" color={theme.colors.primary[700]}>
            {spawnStageLabel(session.status)}
          </AppText>
        </View>

        {filteredHistory.length > 0 ? (
          <View style={styles.timelineContainer}>
            {filteredHistory.map((item, index) => {
              const isLatest = index === filteredHistory.length - 1;
              const description = spawnProgressNote(item.stage, item.description);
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
                        {spawnStageLabel(item.stage)}
                      </AppText>
                      <AppText variant="caption" color={theme.colors.text.muted}>
                        {formatDate(item.timestamp)}
                      </AppText>
                    </View>
                    {description ? (
                      <AppText variant="caption" color={theme.colors.text.muted}>
                        {description}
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
      <CustomerSpawnReports
        orderId={session.order_id}
        sessionId={session.session_id}
        mushroomName={session.mushroom_name}
        mushroomImageUri={mushroomImageUri}
      />
      <CustomerConsultations type="spawn" sessionId={session.session_id} />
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
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border.light,
    gap: theme.spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.xs,
  },
  sectionDescription: {
    marginBottom: theme.spacing.md,
  },
  currentStatus: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  gridColumn: {
    flex: 1,
    minWidth: '45%',
    gap: theme.spacing.xxs,
  },
  timelineContainer: {
    gap: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  timelineDotLine: {
    alignItems: 'center',
    width: 14,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.neutral[300],
    marginTop: 4,
  },
  timelineDotLatest: {
    backgroundColor: theme.colors.primary[600],
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: theme.colors.neutral[200],
    marginTop: 4,
  },
  timelineContent: {
    flex: 1,
    backgroundColor: theme.colors.neutral[50],
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    gap: theme.spacing.xxs,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
  },
});
