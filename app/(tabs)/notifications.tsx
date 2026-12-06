import { useRealtimeRefresh } from '@/app/providers/RealtimeProvider';
import { AppAlert as Alert, AppModal as Modal } from '../../src/shared/components/feedback/AppDialog';
import { Ionicons } from '@expo/vector-icons';
import { useReadNotificationMutation, useReadAllNotificationsMutation } from '../../src/features/notification/data/notificationApi';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { Image } from 'expo-image';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { theme } from '../../src/core/theme';
import { formatVietnamDateTime } from '../../src/core/utils';
import { useAuth } from '../../src/features/auth';
import {
  CustomerNotification,
  DeviceIncident,
  notificationRepository,
} from '../../src/features/notification';
import {
  CustomerCultivationStatus,
  CustomerOrder,
  orderRepository,
} from '../../src/features/order';
import { MushroomType, cultivationRepository } from '../../src/features/cultivation';
import {
  AppButton,
  AppCard,
  AppDivider,
  AppEmptyState,
  AppHeader,
  AppText,
  ScreenContainer,
  ScrollToTopButton,
} from '../../src/shared/components';

type NotificationFilter = 'all' | 'unread' | 'read';

interface SessionMushroomAsset {
  imageUrl: string | null;
  mushroomName: string | null;
}

function normalizeMushroomName(name?: string | null): string {
  return (name ?? '')
    .toLowerCase()
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^nam\s+/i, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function getSessionMushroomAsset(
  session: CustomerCultivationStatus['sessions'][number],
  order: CustomerOrder,
  catalog: MushroomType[]
): SessionMushroomAsset {
  const items = order.items || order.order_items || [];
  const orderItem =
    session.order_item_id == null
      ? undefined
      : items.find((item) => item.order_item_id === session.order_item_id);
  const mushroomType = orderItem?.mushroom_type_id
    ? catalog.find((item) => item.mushroom_type_id === orderItem.mushroom_type_id)
    : catalog.find(
        (item) =>
          normalizeMushroomName(item.name) ===
          normalizeMushroomName(session.mushroom_name)
      );
  const imageUrl =
    mushroomType?.image_url?.trim() || orderItem?.image_url?.trim() || null;

  return {
    imageUrl,
    mushroomName: session.mushroom_name || orderItem?.mushroom_name || mushroomType?.name || null,
  };
}

function isCultivationSessionNotification(notification: CustomerNotification): boolean {
  return (
    notification.reference_type?.toUpperCase() === 'CULTIVATION_SESSION' ||
    notification.notification_type.toUpperCase().startsWith('CULTIVATION_')
  );
}

function localizeNotificationText(notification: CustomerNotification) {
  const { notification_type: type } = notification;
  const title = notification.title.trim();
  const message = notification.message.trim();

  if (type === 'CULTIVATION_STARTED') {
    return {
      title: 'Đơn hàng đang được chuẩn bị',
      message: 'Đơn hàng đã được xác nhận thanh toán. Trang trại đang chuẩn bị phôi nấm cho bạn.',
    };
  }

  if (type === 'PAYMENT_REFUND_REQUIRED') {
    return {
      title: 'Cần hoàn tiền cho đơn hàng',
      message:
        'Khoản thanh toán được ghi nhận sau khi thời gian giữ khay đã hết và tài nguyên không còn. Đội ngũ SmartMush sẽ liên hệ và hỗ trợ hoàn tiền cho bạn.',
    };
  }

  if (type === 'CULTIVATION_COMPLETED') {
    return {
      title: 'Vụ trồng đã hoàn tất',
      message: message || 'Phiên trồng nấm của bạn đã hoàn tất.',
    };
  }

  if (type === 'CULTIVATION_CANCELLED') {
    return {
      title: 'Phiên nuôi trồng đã bị hủy',
      message: message
        ? `Phiên nuôi trồng đã bị hủy. Lý do: ${message}`
        : 'Phiên nuôi trồng của bạn đã bị hủy.',
    };
  }

  if (type === 'OPERATOR_MESSAGE') {
    if (title === 'Expected harvest date updated') {
      const date = message.match(/Expected harvest date changed to\s+(.+)\.?$/i)?.[1];
      return {
        title: 'Đã cập nhật ngày thu hoạch dự kiến',
        message: date
          ? `Ngày thu hoạch dự kiến đã được cập nhật thành ${date}.`
          : 'Ngày thu hoạch dự kiến đã được cập nhật.',
      };
    }

    if (title === 'Mushrooms ready for harvest') {
      return {
        title: 'Nấm đã sẵn sàng để thu hoạch',
        message: 'Vui lòng chọn nhận nấm tại trang trại hoặc giao hàng.',
      };
    }
  }

  if (type === 'MUSHROOM_DISEASE') {
    if (title === 'New consultation message') {
      return {
        title: 'Tin nhắn tư vấn mới',
        message: message === 'New photo attached' ? 'Đã gửi ảnh mới.' : notification.message,
      };
    }

    if (title === 'Expert accepted consultation') {
      return {
        title: 'Chuyên gia đã nhận yêu cầu tư vấn',
        message: 'Chuyên gia đã nhận yêu cầu tư vấn và đang xem xét.',
      };
    }

    if (
      title === 'Treatment update submitted' ||
      title === 'Treatment approved' ||
      title === 'More treatment required' ||
      title === 'Issue resolved'
    ) {
      const issueId = message.match(/issue\s+#?(\d+)/i)?.[1];
      const issue = issueId ? `sự cố #${issueId}` : 'sự cố';
      if (title === 'Treatment update submitted') {
        return {
          title: 'Đã gửi cập nhật xử lý',
          message: `Nhân viên trang trại đã gửi cập nhật xử lý cho ${issue}, chờ chuyên gia đánh giá.`,
        };
      }
      if (title === 'Treatment approved') {
        return {
          title: 'Chuyên gia đã duyệt kết quả xử lý',
          message: `Chuyên gia đã duyệt kết quả xử lý; ${issue} vẫn đang được theo dõi.`,
        };
      }
      if (title === 'More treatment required') {
        return {
          title: 'Cần xử lý bổ sung',
          message: `Chuyên gia yêu cầu xử lý bổ sung cho ${issue}.`,
        };
      }
      return {
        title: 'Sự cố đã được giải quyết',
        message: `Chuyên gia đã xác nhận ${issue} đã được giải quyết.`,
      };
    }

    if (title === 'New mushroom diagnosis request') {
      const issueId = message.match(/issue\s+#?(\d+)/i)?.[1];
      return {
        title: 'Yêu cầu chuyên gia chẩn đoán nấm mới',
        message: issueId
          ? `Có yêu cầu tư vấn chuyên gia mới cho sự cố nấm #${issueId}.`
          : 'Có yêu cầu tư vấn chuyên gia mới về sự cố nấm.',
      };
    }

    if (title === 'Additional issue information provided') {
      const issueTitle = message.match(/issue\s+"(.+)"\.?$/i)?.[1];
      return {
        title: 'Đã bổ sung thông tin sự cố',
        message: issueTitle
          ? `Nhân viên đã bổ sung thông tin cho sự cố “${issueTitle}”.`
          : 'Nhân viên đã bổ sung thông tin cho sự cố.',
      };
    }

    if (
      title === 'More information requested' ||
      title === 'Expert diagnosis available'
    ) {
      const issueTitle = message.match(/issue\s+"(.+)"\.?$/i)?.[1];
      const needsMoreInfo = title === 'More information requested';
      return {
        title: needsMoreInfo ? 'Chuyên gia cần thêm thông tin' : 'Đã có kết quả chẩn đoán từ chuyên gia',
        message: issueTitle
          ? needsMoreInfo
            ? `Chuyên gia cần thêm thông tin về sự cố “${issueTitle}”.`
            : `Chuyên gia đã gửi kết quả chẩn đoán và phương án xử lý cho sự cố “${issueTitle}”.`
          : needsMoreInfo
            ? message || 'Chuyên gia cần thêm thông tin về sự cố nấm.'
            : 'Chuyên gia đã gửi kết quả chẩn đoán và phương án xử lý sự cố nấm.',
      };
    }
  }

  return { title: notification.title, message: notification.message };
}

/**
 * Returns icon based on notification type and reference type
 */
const notificationIcon = (
  type: string,
  refType?: string | null
): keyof typeof Ionicons.glyphMap => {
  const normalizedType = type.toUpperCase();
  const normalizedRefType = refType?.toUpperCase() ?? '';
  if (
    normalizedRefType.includes('DEVICE') ||
    normalizedRefType.includes('IOT') ||
    normalizedType.startsWith('DEVICE_') ||
    normalizedType.includes('IOT')
  ) {
    return 'hardware-chip-outline';
  }
  if (normalizedRefType === 'CULTIVATION_SESSION') return 'image-outline';
  switch (normalizedType) {
    case 'CULTIVATION_STARTED':
    case 'CULTIVATION_COMPLETED':
    case 'CULTIVATION_CANCELLED':
    case 'CULTIVATION_STATUS':
      return 'image-outline';
    case 'MUSHROOM_DISEASE':
      return 'leaf-outline';
    default:
      return 'chatbubble-ellipses-outline';
  }
};

/**
 * Translate IoT device type
 */
function formatDeviceType(type?: string): string {
  switch (type) {
    case 'MASTER':
      return 'Thiết bị trung tâm';
    case 'NODE':
      return 'Node cảm biến tầng';
    case 'SENSOR':
      return 'Đầu đo cảm biến';
    default:
      return type || 'Thiết bị IoT';
  }
}

/**
 * Format incident location from available fields
 */
function formatIncidentLocation(incident?: DeviceIncident | null): string {
  if (!incident) return 'Không có thông tin vị trí';
  const parts: string[] = [];
  if (incident.floor_id != null) {
    parts.push(`Tầng #${incident.floor_id}`);
  }
  if (incident.master_id != null) {
    parts.push(`Master #${incident.master_id}`);
  }
  if (incident.node_address != null) {
    parts.push(`Node #${incident.node_address}`);
  }
  if (incident.sensor_address != null) {
    parts.push(`Cảm biến #${incident.sensor_address}`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Không xác định';
}

export default function NotificationsScreen() {
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const [readNotification] = useReadNotificationMutation();
  const [readAllNotifications] = useReadAllNotificationsMutation();
  const router = useRouter();
  const { user, isCustomer, isFarmOperator, isAdmin } = useAuth();

  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mushroomAssetError, setMushroomAssetError] = useState<string | null>(null);
  const [sessionMushroomAssets, setSessionMushroomAssets] = useState<
    Record<string, SessionMushroomAsset>
  >({});
  const sessionMushroomAssetsRef = useRef<Record<string, SessionMushroomAsset>>({});
  const mushroomAssetOwner = useRef<string | null>(null);
  const pendingMushroomAssetIds = useRef(new Set<string>());
  const customerKey = String(user?.user_id ?? user?.id ?? 'anonymous');
  const totalUnreadCount = unreadCount;

  // Detail Modal State
  const [selectedNotification, setSelectedNotification] =
    useState<CustomerNotification | null>(null);
  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);

  // Confirm Repair Modal State
  const [isRepairModalVisible, setIsRepairModalVisible] = useState(false);
  const [repairNote, setRepairNote] = useState('');
  const [confirmingRepair, setConfirmingRepair] = useState(false);
  const [repairFormError, setRepairFormError] = useState<string | null>(null);

  const mergeSessionMushroomAssets = useCallback(
    (updates: Record<string, SessionMushroomAsset>) => {
      const merged = { ...sessionMushroomAssetsRef.current };
      for (const [sessionId, asset] of Object.entries(updates)) {
        if (!asset.imageUrl && merged[sessionId]?.imageUrl) continue;
        merged[sessionId] = asset;
      }
      sessionMushroomAssetsRef.current = merged;
      setSessionMushroomAssets(merged);
    },
    []
  );

  const loadSessionMushroomAssets = useCallback(
    async (sourceNotifications: CustomerNotification[]) => {
      if (!isCustomer || isFarmOperator || isAdmin || !user) return;

      if (mushroomAssetOwner.current !== customerKey) {
        mushroomAssetOwner.current = customerKey;
        sessionMushroomAssetsRef.current = {};
        pendingMushroomAssetIds.current.clear();
        setSessionMushroomAssets({});
        setMushroomAssetError(null);
      }

      const requestedIds = [
        ...new Set(
          sourceNotifications
            .filter(isCultivationSessionNotification)
            .map((notification) => String(notification.reference_id ?? ''))
            .filter((id) => /^\d+$/.test(id) && Number(id) > 0)
        ),
      ];
      const missingIds = requestedIds.filter(
        (id) =>
          !sessionMushroomAssetsRef.current[id] &&
          !pendingMushroomAssetIds.current.has(id)
      );
      if (missingIds.length === 0) return;
      missingIds.forEach((id) => pendingMushroomAssetIds.current.add(id));

      try {
        const [ordersResult, catalogResult] = await Promise.allSettled([
          orderRepository.getCustomerOrders(),
          cultivationRepository.getMushroomTypes(),
        ]);
        if (ordersResult.status === 'rejected') throw ordersResult.reason;
        const orders = ordersResult.value;
        const catalog =
          catalogResult.status === 'fulfilled' ? catalogResult.value : [];

        const statusResults: PromiseSettledResult<CustomerCultivationStatus>[] = [];
        for (let start = 0; start < orders.length; start += 5) {
          const batch = orders.slice(start, start + 5);
          statusResults.push(
            ...(await Promise.allSettled(
              batch.map((order) =>
                orderRepository.getCustomerCultivationStatus(order.order_id)
              )
            ))
          );
        }
        const updates: Record<string, SessionMushroomAsset> = {};
        statusResults.forEach((result, index) => {
          if (result.status !== 'fulfilled') return;

          const order = orders[index];
          for (const session of result.value.sessions) {
            const sessionId = String(session.session_id);
            if (!missingIds.includes(sessionId)) continue;
            updates[sessionId] = getSessionMushroomAsset(session, order, catalog);
          }
        });

        if (mushroomAssetOwner.current === customerKey) {
          mergeSessionMushroomAssets(updates);
          const unresolvedIds = missingIds.filter(
            (id) => !sessionMushroomAssetsRef.current[id]?.imageUrl
          );
          const firstStatusFailure = statusResults.find(
            (result) => result.status === 'rejected'
          );
          const assetError =
            unresolvedIds.length === 0
              ? null
              : firstStatusFailure?.status === 'rejected'
              ? `Không thể tải phiên trồng để tìm ảnh nấm: ${
                  firstStatusFailure.reason instanceof Error
                    ? firstStatusFailure.reason.message
                    : 'lỗi kết nối máy chủ.'
                }`
              : catalogResult.status === 'rejected'
              ? `Không thể tải danh mục ảnh nấm: ${
                  catalogResult.reason instanceof Error
                    ? catalogResult.reason.message
                    : 'lỗi kết nối máy chủ.'
                }`
              : 'Chưa tìm được ảnh loại nấm cho một số thông báo.';
          setMushroomAssetError(
            assetError
          );
        }
      } catch (error: unknown) {
        if (mushroomAssetOwner.current === customerKey) {
          setMushroomAssetError(
            error instanceof Error
              ? `Không thể tải ảnh nấm cho thông báo: ${error.message}`
              : 'Không thể tải ảnh nấm cho thông báo.'
          );
        }
      } finally {
        if (mushroomAssetOwner.current === customerKey) {
          missingIds.forEach((id) => pendingMushroomAssetIds.current.delete(id));
        }
      }
    },
    [customerKey, isAdmin, isCustomer, isFarmOperator, mergeSessionMushroomAssets, user]
  );

  const loadNotifications = useCallback(
    async (nextPage = 1, append = false) => {
      try {
        setErrorMessage(null);
        const result = await notificationRepository.getNotifications({
          page: nextPage,
          pageSize: 20,
          isRead: filter === 'all' ? undefined : filter === 'read',
        });
        setNotifications((current) =>
          append ? [...current, ...result.notifications] : result.notifications
        );
        void loadSessionMushroomAssets(result.notifications);
        setPage(result.page);
        setTotalPages(result.totalPages);
        setUnreadCount(result.unreadCount);
      } catch (error: unknown) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Không thể tải thông báo. Vui lòng thử lại.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [filter, loadSessionMushroomAssets]
  );

  useRealtimeRefresh('complaint:updated', () => loadNotifications());
  useRealtimeRefresh('notification:new', () => loadNotifications());

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      const intervalId = setInterval(() => {
        void loadNotifications();
      }, 60_000);
      return () => clearInterval(intervalId);
    }, [loadNotifications])
  );

  const handleMarkRead = async (notification: CustomerNotification) => {
    if (notification.is_read) return;

    try {
      const updated = await readNotification(
        notification.notification_id
      ).unwrap();
      setNotifications((current) =>
        filter === 'unread'
          ? current.filter((item) => item.notification_id !== updated.notification_id)
          : current.map((item) =>
              item.notification_id === updated.notification_id
                ? { ...item, is_read: true, read_at: updated.read_at }
                : item
            )
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch {
      // Ignore background read error
    }
  };

  const handleOpenNotification = (notification: CustomerNotification) => {
    setSelectedNotification(notification);
    setIsDetailModalVisible(true);
    if (!notification.is_read) {
      handleMarkRead(notification);
    }
  };

  const handleMarkAllRead = async () => {
    if (totalUnreadCount === 0 || markingAll) return;
    try {
      setMarkingAll(true);
      if (unreadCount > 0) {
        await readAllNotifications().unwrap();
      }
      await loadNotifications();
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Không thể đánh dấu tất cả đã đọc.'
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleLoadMore = () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    loadNotifications(page + 1, true);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadNotifications();
  };

  const handleOpenRepairModal = () => {
    setRepairNote('');
    setRepairFormError(null);
    setIsRepairModalVisible(true);
  };

  const handleConfirmRepair = async () => {
    if (!selectedNotification) return;
    const notificationId = selectedNotification.notification_id;

    try {
      setConfirmingRepair(true);
      setRepairFormError(null);

      const res = await notificationRepository.confirmRepair(
        notificationId,
        repairNote
      );
      const updatedIncident = res.data;

      // Close repair modal on success
      setIsRepairModalVisible(false);
      setRepairNote('');

      Alert.alert(
        'Thành công',
        res.message || 'Đã xác nhận sửa xong thiết bị.'
      );

      // 1. Update selectedNotification in detail modal so UI immediately syncs
      setSelectedNotification((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          device_incident: {
            ...prev.device_incident,
            ...updatedIncident,
            status: 'RESOLVED',
            can_confirm_repair: false,
          },
        };
      });

      // 2. Update notifications in state for this notification AND other notifications with same incident_id
      setNotifications((current) =>
        current.map((item) => {
          const matchNotification = item.notification_id === notificationId;
          const matchIncident =
            item.device_incident &&
            updatedIncident &&
            item.device_incident.incident_id === updatedIncident.incident_id;

          if (matchNotification || matchIncident) {
            return {
              ...item,
              device_incident: {
                ...item.device_incident,
                ...updatedIncident,
                status: 'RESOLVED',
                can_confirm_repair: false,
              },
            };
          }
          return item;
        })
      );

      // 3. Reload notifications from server
      await loadNotifications();
    } catch (err: unknown) {
      let msg = 'Đã xảy ra lỗi khi xác nhận sửa chữa.';
      let statusCode = 0;
      if (err && typeof err === 'object') {
        const errObj = err as any;
        statusCode =
          errObj.statusCode || errObj.response?.status || errObj.status || 0;
        if (errObj.message) {
          msg = errObj.message;
        }
      }

      if (statusCode === 409) {
        // 409: device hasn't reported recovery data yet. Keep form and repairNote open!
        const alertMsg =
          msg || 'Thiết bị chưa phục hồi. Hãy kiểm tra lại trước khi xác nhận.';
        setRepairFormError(alertMsg);
        Alert.alert('Chưa thể xác nhận', alertMsg);
      } else if (statusCode === 404) {
        // 404: notification doesn't exist or does not belong to user
        Alert.alert(
          'Lỗi',
          'Thông báo không tồn tại hoặc bạn không có quyền truy cập.'
        );
        setIsRepairModalVisible(false);
        setIsDetailModalVisible(false);
        await loadNotifications();
      } else if (statusCode === 403) {
        // 403: forbidden
        const alertMsg =
          'Bạn không có quyền xác nhận (yêu cầu vai trò Farm Operator).';
        setRepairFormError(alertMsg);
        Alert.alert('Không có quyền', alertMsg);
      } else if (statusCode === 400) {
        // 400: validation error
        const alertMsg =
          msg || 'Dữ liệu không hợp lệ. Ghi chú tối đa 1000 ký tự.';
        setRepairFormError(alertMsg);
        Alert.alert('Dữ liệu không hợp lệ', alertMsg);
      } else {
        // Network or server error: keep note, allow retry
        const alertMsg =
          msg || 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.';
        setRepairFormError(alertMsg);
        Alert.alert('Lỗi', alertMsg);
      }
    } finally {
      setConfirmingRepair(false);
    }
  };

  const activeIncident = selectedNotification?.device_incident;
  const selectedNotificationText = selectedNotification
    ? localizeNotificationText(selectedNotification)
    : null;
  const selectedMushroomAsset =
    selectedNotification && isCultivationSessionNotification(selectedNotification)
      ? sessionMushroomAssets[String(selectedNotification.reference_id)]
      : undefined;
  const visibleNotifications = notifications;
  const isIncidentResolved = activeIncident?.status === 'RESOLVED';
  const canOperatorConfirm =
    isFarmOperator && activeIncident?.can_confirm_repair === true && !isIncidentResolved;

  return (
    <ScreenContainer edges={['left', 'right']}>
      <AppHeader
        title="Thông báo"
        subtitle={
          totalUnreadCount > 0
            ? `${totalUnreadCount} thông báo chưa đọc`
            : 'Cập nhật từ SmartMush'
        }
        rightAction={
          <AppButton
            title="Đọc tất cả"
            variant="ghost"
            size="sm"
            loading={markingAll}
            disabled={totalUnreadCount === 0 || markingAll}
            onPress={handleMarkAllRead}
          />
        }
      />
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.content}
        onScroll={(event) => setShowScrollToTop(event.nativeEvent.contentOffset.y > 300)}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        <View style={styles.filters}>
          {([
            ['all', 'Tất cả'],
            ['unread', 'Chưa đọc'],
            ['read', 'Đã đọc'],
          ] as const).map(([value, title]) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === value }}
              onPress={() => { if (filter !== value) { setLoading(true); setFilter(value); } }}
              style={[
                styles.filterButton,
                filter === value && styles.filterButtonSelected,
              ]}
            >
              <AppText
                variant="captionMedium"
                weight="bold"
                color={
                  filter === value
                    ? theme.colors.primary[700]
                    : theme.colors.text.secondary
                }
              >
                {title}
              </AppText>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary[500]} />
            <AppText variant="bodySmall" color={theme.colors.text.secondary}>
              Đang tải thông báo...
            </AppText>
          </View>
        ) : errorMessage && visibleNotifications.length === 0 ? (
          <View style={styles.center}>
            <Ionicons
              name="alert-circle-outline"
              size={40}
              color={theme.colors.error.main}
            />
            <AppText
              variant="bodySmall"
              color={theme.colors.error.main}
              align="center"
            >
              {errorMessage}
            </AppText>
            <AppButton
              title="Thử lại"
              variant="outline"
              size="sm"
              onPress={() => loadNotifications()}
            />
          </View>
        ) : visibleNotifications.length === 0 ? (
          <AppEmptyState
            icon={
              <Ionicons
                name="notifications-outline"
                size={48}
                color={theme.colors.text.muted}
              />
            }
            title={
              filter === 'unread'
                ? 'Không có thông báo chưa đọc'
                : 'Chưa có thông báo'
            }
            description="Các cập nhật về đơn hàng, thiết bị IoT và quá trình nuôi trồng sẽ xuất hiện tại đây."
          />
        ) : (
          <>
            {errorMessage ? (
              <AppText variant="caption" color={theme.colors.error.main}>
                {errorMessage}
              </AppText>
            ) : null}
            {mushroomAssetError ? (
              <AppText variant="caption" color={theme.colors.warning.dark}>
                {mushroomAssetError}
              </AppText>
            ) : null}
            {visibleNotifications.map((notification) => {
              const isIncident =
                notification.reference_type === 'DEVICE_INCIDENT' ||
                Boolean(notification.device_incident);
              const incident = notification.device_incident;
              const mushroomAsset = isCultivationSessionNotification(notification)
                ? sessionMushroomAssets[String(notification.reference_id)]
                : undefined;
              const localizedText = localizeNotificationText(notification);

              return (
                <Pressable
                  key={notification.notification_id}
                  accessibilityRole="button"
                  accessibilityLabel={`${localizedText.title}. ${
                    notification.is_read ? 'Đã đọc' : 'Chưa đọc'
                  }`}
                  onPress={() => handleOpenNotification(notification)}
                >
                  <AppCard
                    elevation="xs"
                    style={[
                      styles.notificationCard,
                      !notification.is_read && styles.unreadCard,
                    ]}
                  >
                    <View style={styles.notificationRow}>
                      <View
                        style={[
                          styles.iconWrapper,
                          {
                            backgroundColor: notification.is_read
                              ? theme.colors.neutral[100]
                              : isIncident
                              ? 'rgba(239, 68, 68, 0.1)'
                              : theme.colors.primary[50],
                          },
                        ]}
                      >
                        {mushroomAsset?.imageUrl ? (
                          <Image
                            source={{ uri: mushroomAsset.imageUrl }}
                            contentFit="cover"
                            accessibilityLabel={
                              mushroomAsset.mushroomName
                                ? `Nấm ${mushroomAsset.mushroomName}`
                                : 'Nấm đang được trồng'
                            }
                            style={styles.notificationImage}
                          />
                        ) : (
                          <Ionicons
                            name={notificationIcon(
                              notification.notification_type,
                              notification.reference_type
                            )}
                            size={22}
                            color={
                              notification.is_read
                                ? theme.colors.neutral[600]
                                : isIncident
                                ? theme.colors.error.main
                                : theme.colors.primary[600]
                            }
                          />
                        )}
                      </View>
                      <View style={styles.notificationBody}>
                        <View style={styles.titleRow}>
                          <AppText
                            variant="label"
                            weight="bold"
                            style={styles.title}
                            numberOfLines={2}
                          >
                            {localizedText.title}
                          </AppText>
                          {!notification.is_read ? (
                            <View style={styles.unreadDot} />
                          ) : null}
                        </View>
                        <AppText
                          variant="bodySmall"
                          color={theme.colors.text.secondary}
                          numberOfLines={3}
                        >
                          {localizedText.message}
                        </AppText>

                        {/* Incident Tag on card if applicable */}
                        {isIncident && incident && (
                          <View style={styles.incidentTagRow}>
                            <View
                              style={[
                                styles.incidentTag,
                                {
                                  backgroundColor:
                                    incident.status === 'RESOLVED'
                                      ? 'rgba(34, 197, 94, 0.12)'
                                      : 'rgba(234, 179, 8, 0.15)',
                                },
                              ]}
                            >
                              <Ionicons
                                name={
                                  incident.status === 'RESOLVED'
                                    ? 'checkmark-circle'
                                    : 'alert-circle'
                                }
                                size={12}
                                color={
                                  incident.status === 'RESOLVED'
                                    ? theme.colors.success.dark
                                    : theme.colors.warning.dark
                                }
                              />
                              <AppText
                                variant="caption"
                                weight="bold"
                                color={
                                  incident.status === 'RESOLVED'
                                    ? theme.colors.success.dark
                                    : theme.colors.warning.dark
                                }
                              >
                                {incident.status === 'RESOLVED'
                                  ? 'Đã giải quyết'
                                  : 'Chưa giải quyết'}
                              </AppText>
                            </View>
                            {incident.device_type && (
                              <View style={styles.deviceTypeTag}>
                                <AppText
                                  variant="caption"
                                  color={theme.colors.text.secondary}
                                >
                                  {formatDeviceType(incident.device_type)}
                                </AppText>
                              </View>
                            )}
                          </View>
                        )}

                        <AppText variant="caption" color={theme.colors.text.muted}>
                          {formatVietnamDateTime(notification.created_at)}
                        </AppText>
                      </View>
                    </View>
                  </AppCard>
                </Pressable>
              );
            })}
            {page < totalPages ? (
              <AppButton
                title="Tải thêm thông báo"
                variant="outline"
                size="sm"
                loading={loadingMore}
                onPress={handleLoadMore}
              />
            ) : null}
          </>
        )}
      </ScrollView>
      <ScrollToTopButton
        visible={showScrollToTop}
        onPress={() => scrollViewRef.current?.scrollTo({ y: 0, animated: true })}
      />

      {/* ================= MODAL: CHI TIẾT THÔNG BÁO ================= */}
      <Modal
        visible={isDetailModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsDetailModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderTitleRow}>
                {selectedMushroomAsset?.imageUrl ? (
                  <Image
                    source={{ uri: selectedMushroomAsset.imageUrl }}
                    contentFit="cover"
                    accessibilityLabel={
                      selectedMushroomAsset.mushroomName
                        ? `Nấm ${selectedMushroomAsset.mushroomName}`
                        : 'Nấm đang được trồng'
                    }
                    style={styles.modalMushroomImage}
                  />
                ) : (
                  <Ionicons
                    name={notificationIcon(
                      selectedNotification?.notification_type || '',
                      selectedNotification?.reference_type
                    )}
                    size={20}
                    color={theme.colors.primary[600]}
                  />
                )}
                <AppText variant="h3" weight="bold">
                  Chi tiết thông báo
                </AppText>
              </View>
              <Pressable
                onPress={() => setIsDetailModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={24} color={theme.colors.text.muted} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalBodyScroll}
              showsVerticalScrollIndicator={false}
            >
              {/* Notification Core Info */}
              <View style={styles.detailSection}>
                <AppText variant="title" weight="bold" color={theme.colors.text.primary}>
                  {selectedNotificationText?.title}
                </AppText>
                <AppText variant="caption" color={theme.colors.text.muted}>
                  {formatVietnamDateTime(selectedNotification?.created_at)}
                </AppText>
                <AppText
                  variant="bodyMedium"
                  color={theme.colors.text.secondary}
                  style={styles.detailMessageText}
                >
                  {selectedNotificationText?.message}
                </AppText>
              </View>

              {(isAdmin || isFarmOperator) && selectedNotification?.reference_type === 'CULTIVATION_ISSUE' && !!selectedNotification.reference_id && (
                <AppButton title="Xem phản hồi của chuyên gia" variant="outline" onPress={() => {
                  setIsDetailModalVisible(false);
                  router.push({ pathname: '/expert-support', params: { issueId: String(selectedNotification.reference_id) } });
                }} />
              )}

              {/* ================= SECTION: SỰ CỐ THIẾT BỊ IOT ================= */}
              {activeIncident ? (
                <>
                  <AppDivider spacing="sm" />

                  <View style={styles.incidentBox}>
                    <View style={styles.incidentHeaderRow}>
                      <View style={styles.incidentTitleWithIcon}>
                        <Ionicons
                          name="hardware-chip-outline"
                          size={18}
                          color={theme.colors.error.main}
                        />
                        <AppText variant="label" weight="bold" color={theme.colors.text.primary}>
                          SỰ CỐ THIẾT BỊ IOT
                        </AppText>
                      </View>

                      {/* Status Badge: OPEN (Chưa giải quyết) / RESOLVED (Đã giải quyết) */}
                      <View
                        style={[
                          styles.incidentStatusBadge,
                          {
                            backgroundColor: isIncidentResolved
                              ? 'rgba(34, 197, 94, 0.12)'
                              : 'rgba(234, 179, 8, 0.15)',
                          },
                        ]}
                      >
                        <Ionicons
                          name={isIncidentResolved ? 'checkmark-circle' : 'alert-circle'}
                          size={14}
                          color={
                            isIncidentResolved
                              ? theme.colors.success.dark
                              : theme.colors.warning.dark
                          }
                        />
                        <AppText
                          variant="captionMedium"
                          weight="bold"
                          color={
                            isIncidentResolved
                              ? theme.colors.success.dark
                              : theme.colors.warning.dark
                          }
                        >
                          {isIncidentResolved ? 'Đã giải quyết' : 'Chưa giải quyết'}
                        </AppText>
                      </View>
                    </View>

                    <AppDivider spacing="xs" />

                    {/* Incident Details Grid */}
                    <View style={styles.incidentMetaGrid}>
                      <View style={styles.metaRow}>
                        <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                          Loại thiết bị:
                        </AppText>
                        <AppText variant="captionMedium" weight="bold" color={theme.colors.text.primary} style={styles.metaValue}>
                          {formatDeviceType(activeIncident.device_type)}
                        </AppText>
                      </View>

                      <View style={styles.metaRow}>
                        <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                          Vị trí lắp đặt:
                        </AppText>
                        <AppText variant="captionMedium" weight="medium" color={theme.colors.text.primary} style={styles.metaValue}>
                          {formatIncidentLocation(activeIncident)}
                        </AppText>
                      </View>

                      <View style={styles.metaRow}>
                        <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                          Lý do phát hiện:
                        </AppText>
                        <AppText variant="captionMedium" color={theme.colors.error.main} style={styles.metaValue}>
                          {activeIncident.reason || 'Mất kết nối hoặc sai lệch thông số'}
                        </AppText>
                      </View>

                      <View style={styles.metaRow}>
                        <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                          Thời điểm phát hiện:
                        </AppText>
                        <AppText variant="captionMedium" color={theme.colors.text.secondary} style={styles.metaValue}>
                          {formatVietnamDateTime(activeIncident.detected_at, '—')}
                        </AppText>
                      </View>

                      {/* RESOLVED details */}
                      {isIncidentResolved && (
                        <>
                          <View style={styles.metaRow}>
                            <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                              Thời điểm giải quyết:
                            </AppText>
                            <AppText variant="captionMedium" color={theme.colors.success.dark} weight="bold" style={styles.metaValue}>
                              {formatVietnamDateTime(activeIncident.resolved_at, '—')}
                            </AppText>
                          </View>

                          <View style={styles.metaRow}>
                            <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                              Ghi chú sửa chữa:
                            </AppText>
                            <AppText variant="captionMedium" color={theme.colors.text.primary} style={styles.metaValue}>
                              {activeIncident.repair_note || 'Không có ghi chú'}
                            </AppText>
                          </View>

                          {activeIncident.resolved_by ? (
                            <View style={styles.metaRow}>
                              <AppText variant="caption" color={theme.colors.text.muted} style={styles.metaLabel}>
                                Người xác nhận:
                              </AppText>
                              <AppText variant="captionMedium" color={theme.colors.text.secondary} style={styles.metaValue}>
                                ID #{activeIncident.resolved_by}
                              </AppText>
                            </View>
                          ) : null}
                        </>
                      )}
                    </View>

                    {/* Operational Actions & Guidelines */}
                    {!isIncidentResolved && (
                      <View style={styles.incidentActionBox}>
                        {canOperatorConfirm ? (
                          <>
                            <View style={styles.operatorNoticeBox}>
                              <Ionicons
                                name="information-circle-outline"
                                size={18}
                                color={theme.colors.primary[700]}
                              />
                              <AppText
                                variant="caption"
                                color={theme.colors.primary[700]}
                                style={{ flex: 1 }}
                              >
                                Sự cố này đã có thể xác nhận sửa xong. Vui lòng kiểm tra thực tế phần cứng trước khi xác nhận.
                              </AppText>
                            </View>

                            <AppButton
                              title="Xác nhận đã sửa xong"
                              variant="primary"
                              size="md"
                              leftIcon={
                                <Ionicons
                                  name="checkmark-circle-outline"
                                  size={18}
                                  color="#FFFFFF"
                                />
                              }
                              onPress={handleOpenRepairModal}
                              style={styles.confirmRepairBtn}
                            />
                          </>
                        ) : isFarmOperator ? (
                          <View style={styles.pendingRecoveryNotice}>
                            <Ionicons
                              name="hourglass-outline"
                              size={18}
                              color={theme.colors.warning.dark}
                            />
                            <AppText
                              variant="caption"
                              color={theme.colors.warning.dark}
                              style={{ flex: 1 }}
                            >
                              Hệ thống đang theo dõi tín hiệu thiết bị. Nút xác nhận sửa xong sẽ kích hoạt khi thiết bị gửi dữ liệu ổn định trở lại.
                            </AppText>
                          </View>
                        ) : (
                          /* Admin & Customer view only notice */
                          <View style={styles.viewerNoticeBox}>
                            <Ionicons
                              name="eye-outline"
                              size={16}
                              color={theme.colors.text.secondary}
                            />
                            <AppText
                              variant="caption"
                              color={theme.colors.text.secondary}
                              style={{ flex: 1 }}
                            >
                              {isAdmin
                                ? 'Quyền Quản trị viên: Theo dõi tiến độ sự cố. Xác nhận sửa chữa do Kỹ thuật viên nông trại thực hiện.'
                                : 'Thông báo theo dõi sự cố thiết bị tại trang trại.'}
                            </AppText>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================= MODAL: FORM XÁC NHẬN SỬA CHỮA (FARM OPERATOR) ================= */}
      <Modal
        visible={isRepairModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!confirmingRepair) setIsRepairModalVisible(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.repairModalCard}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderTitleRow}>
                <Ionicons
                  name="shield-checkmark"
                  size={20}
                  color={theme.colors.primary[600]}
                />
                <AppText variant="h3" weight="bold">
                  Xác nhận sửa xong
                </AppText>
              </View>
              <Pressable
                disabled={confirmingRepair}
                onPress={() => setIsRepairModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={24} color={theme.colors.text.muted} />
              </Pressable>
            </View>

            {/* Device Info Summary */}
            {activeIncident && (
              <View style={styles.repairDeviceSummary}>
                <AppText variant="captionMedium" weight="bold" color={theme.colors.text.primary}>
                  {formatDeviceType(activeIncident.device_type)}
                </AppText>
                <AppText variant="caption" color={theme.colors.text.secondary}>
                  Vị trí: {formatIncidentLocation(activeIncident)}
                </AppText>
              </View>
            )}

            {/* Error Message if 409 or network failure */}
            {repairFormError && (
              <View style={styles.repairErrorBanner}>
                <Ionicons
                  name="alert-circle"
                  size={16}
                  color={theme.colors.error.main}
                />
                <AppText
                  variant="caption"
                  color={theme.colors.error.main}
                  style={{ flex: 1 }}
                >
                  {repairFormError}
                </AppText>
              </View>
            )}

            {/* Input Note */}
            <View style={styles.repairInputContainer}>
              <AppText variant="label" weight="medium" color={theme.colors.text.primary}>
                Ghi chú sửa chữa (không bắt buộc):
              </AppText>
              <TextInput
                style={styles.repairTextInput}
                multiline
                numberOfLines={4}
                maxLength={1000}
                placeholder="VD: Đã kiểm tra dây nguồn và đầu đo cảm biến, thiết bị đã hoạt động ổn định trở lại."
                placeholderTextColor={theme.colors.text.muted}
                value={repairNote}
                onChangeText={setRepairNote}
                editable={!confirmingRepair}
                textAlignVertical="top"
              />
              <AppText variant="caption" color={theme.colors.text.muted} style={styles.charCount}>
                {repairNote.length}/1000 ký tự
              </AppText>
            </View>

            {/* Actions */}
            <View style={styles.repairActionRow}>
              <AppButton
                title="Hủy"
                variant="outline"
                size="md"
                disabled={confirmingRepair}
                onPress={() => setIsRepairModalVisible(false)}
                style={styles.repairActionBtn}
              />
              <AppButton
                title="Xác nhận sửa xong"
                variant="primary"
                size="md"
                loading={confirmingRepair}
                disabled={confirmingRepair}
                onPress={handleConfirmRepair}
                style={styles.repairActionBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: theme.spacing.screenHorizontal,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.sm,
  },
  filters: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.xs,
  },
  filterButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.neutral[100],
  },
  filterButtonSelected: {
    backgroundColor: theme.colors.primary[50],
  },
  center: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.lg,
  },
  notificationCard: {
    padding: theme.spacing.md,
  },
  unreadCard: {
    borderWidth: 1,
    borderColor: theme.colors.primary[100],
  },
  notificationRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    alignItems: 'flex-start',
  },
  iconWrapper: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  notificationImage: {
    width: '100%',
    height: '100%',
  },
  notificationBody: {
    flex: 1,
    gap: theme.spacing.xxs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  title: {
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary[600],
  },
  incidentTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
    marginBottom: 2,
  },
  incidentTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  deviceTypeTag: {
    backgroundColor: theme.colors.neutral[100],
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    maxHeight: '85%',
    gap: theme.spacing.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: theme.spacing.xs,
  },
  modalHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  modalMushroomImage: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.sm,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalBodyScroll: {
    flexGrow: 0,
  },
  detailSection: {
    gap: 6,
    paddingVertical: theme.spacing.xs,
  },
  detailMessageText: {
    lineHeight: 22,
    marginTop: 4,
  },
  incidentBox: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  incidentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  incidentTitleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  incidentStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  incidentMetaGrid: {
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  metaLabel: {
    width: 120,
  },
  metaValue: {
    flex: 1,
    textAlign: 'right',
  },
  incidentActionBox: {
    marginTop: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  operatorNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary[50],
    borderColor: theme.colors.primary[200],
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  confirmRepairBtn: {
    width: '100%',
  },
  pendingRecoveryNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  viewerNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.neutral[100],
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  repairModalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  repairDeviceSummary: {
    backgroundColor: '#F1F5F9',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    gap: 2,
  },
  repairErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  repairInputContainer: {
    gap: 6,
  },
  repairTextInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    fontSize: 14,
    color: '#0F172A',
    minHeight: 100,
    lineHeight: 20,
  },
  charCount: {
    alignSelf: 'flex-end',
  },
  repairActionRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    justifyContent: 'flex-end',
  },
  repairActionBtn: {
    flex: 1,
  },
});
