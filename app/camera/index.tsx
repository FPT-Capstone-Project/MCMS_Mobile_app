import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useCameraLocationsQuery } from '../../src/features/monitoring/data/cameraLocationsApi';
import { cameraLocationLabel } from '../../src/features/monitoring/domain/floorCameras';
import { AppButton, AppHeader, AppText, ScreenContainer } from '../../src/shared/components';

export default function CameraIndexRoute() {
  const router = useRouter();
  const { data: cameras = [], isLoading, isError, refetch } = useCameraLocationsQuery();

  const openCamera = (cameraId: string) => router.push({ pathname: '/camera/[cameraId]', params: { cameraId } });

  return <ScreenContainer edges={['left', 'right', 'bottom']} backgroundColor="#F5F7F9">
    <AppHeader prominent title="Camera phòng nuôi" subtitle="Chọn phòng và tầng để xem trực tiếp" showBack />
    <ScrollView contentContainerStyle={styles.list}>
      {isLoading && <ActivityIndicator accessibilityLabel="Đang tải camera" />}
      {isError && <AppButton title="Tải lại danh sách camera" onPress={refetch} />}
      {!isLoading && !isError && !cameras.length && <AppText>Chưa có camera trong phòng nuôi.</AppText>}
      {cameras.map(camera => <Pressable key={camera.camera_id} accessibilityRole="button"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => openCamera(String(camera.camera_id))}>
        <Ionicons name="videocam-outline" size={24} color="#287A3E" />
        <View style={styles.label}>
          <AppText variant="bodyMedium" weight="600">{cameraLocationLabel(camera)}</AppText>
          <AppText variant="caption">{camera.camera_name}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#64748B" />
      </Pressable>)}
    </ScrollView>
  </ScreenContainer>;
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
    backgroundColor: '#FFFFFF', borderColor: '#E4E9ED', borderWidth: 1, borderRadius: 14 },
  pressed: { opacity: 0.8 },
  label: { flex: 1 },
});
