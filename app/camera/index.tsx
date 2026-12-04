import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { ENV } from '../../src/core/config';
import { floorCameras } from '../../src/features/monitoring/domain/floorCameras';
import { AppHeader, AppText, ScreenContainer } from '../../src/shared/components';

export default function CameraIndexRoute() {
  const router = useRouter();
  const cameras: { cameraId: string; label: string }[] = floorCameras.map(({ floorNumber, cameraId }) => ({
    cameraId, label: `Camera tầng ${floorNumber}`,
  }));
  if (ENV.cameraId && !cameras.some(camera => camera.cameraId === ENV.cameraId)) {
    cameras.push({ cameraId: ENV.cameraId, label: 'Camera mặc định' });
  }

  const openCamera = (cameraId: string) => router.push({ pathname: '/camera/[cameraId]', params: { cameraId } });

  return <ScreenContainer edges={['left', 'right', 'bottom']} backgroundColor="#F5F7F9">
    <AppHeader prominent title="Camera phòng nuôi" subtitle="Chọn tầng để xem trực tiếp" showBack />
    <View style={styles.list}>
      {cameras.map(camera => <Pressable key={camera.cameraId} accessibilityRole="button"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => openCamera(camera.cameraId)}>
        <Ionicons name="videocam-outline" size={24} color="#287A3E" />
        <AppText variant="bodyMedium" weight="600" style={styles.label}>{camera.label}</AppText>
        <Ionicons name="chevron-forward" size={20} color="#64748B" />
      </Pressable>)}
    </View>
  </ScreenContainer>;
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
    backgroundColor: '#FFFFFF', borderColor: '#E4E9ED', borderWidth: 1, borderRadius: 14 },
  pressed: { opacity: 0.8 },
  label: { flex: 1 },
});
