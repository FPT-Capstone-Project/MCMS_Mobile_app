import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppAlert, AppModal } from '../../../../shared/components/feedback/AppDialog';
import { AppButton, AppCard, AppHeader, AppInput, AppText } from '../../../../shared/components';
import { theme } from '../../../../core/theme';
import { GROWTH_STAGE_LABELS } from '../../../../core/constants/growthStages';
import type { CultivationSessionAdmin } from '../../../iot/domain/entities/Iot';
import { operatorConsultationRepository } from '../../../expert/data/repositories/operator-consultation-repository';
import { trayQr, type GrowthStage, type TrayScan, type GrowthOverview } from '../../data/trayQr';
import { cultivationRepository } from '../../data/repositories/CultivationRepository';
import { AppError } from '../../../../core/errors/appError';
import { CultivationAction, cultivationActionStyles } from './CultivationAction';

const DEFAULT_TRAY_CONDITION = 'Bình thường';
const MAX_PHOTOS = 10;
const DEFAULT_MUSHROOM_CONDITION = 'Phát triển bình thường';
const STAGE_ROWS = [
  ['FRUITING_INITIATION', 'PINNING'],
  ['YOUNG_FRUITING', 'MATURATION'],
] as const;

interface Props {
  visible: boolean;
  session: CultivationSessionAdmin | null;
  initialSessionTrayId?: number | null;
  initialAction?: 'issue' | 'growth' | 'sanitation';
  expectedTrayCode?: string;
  expectedTrayId?: number | null;
  onClose: () => void;
  onSuccess: () => void;
}
export function DailyTrayInspectionModal(props: Props) {
  return props.visible ? <TrayWorkflow {...props} /> : null;
}
function TrayWorkflow({
  initialAction,
  session,
  expectedTrayId,
  expectedTrayCode,
  initialSessionTrayId,
  onClose,
  onSuccess,
}: Props) {
  const [permission, ask, checkPermission] = useCameraPermissions({
    request: initialAction !== 'growth',
  });
  const [scan, setScan] = useState<TrayScan | null>(null);
  const [token, setToken] = useState('');
  const [overview, setOverview] = useState<GrowthOverview | null>(null);
  const [action, setAction] = useState<'growth' | 'issue' | null>(
    initialAction === 'growth' ? 'growth' : null
  );
  const [stage, setStage] = useState<GrowthStage | null>(null);
  const [trayCondition, setTrayCondition] = useState(DEFAULT_TRAY_CONDITION);
  const [mushroomCondition, setMushroomCondition] = useState(DEFAULT_MUSHROOM_CONDITION);
  const [notes, setNotes] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('DISEASE');
  const [severity, setSeverity] = useState('MEDIUM');
  const [question, setQuestion] = useState<string | null>(null);
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [issueId, setIssueId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const scrollView = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const showNextTrayControls = useRef(false);
  const lock = useRef(false);
  const scanned = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savedTray, setSavedTray] = useState('');
  useEffect(() => {
    if (!savedTray) return;
    const timeout = setTimeout(() => setSavedTray(''), 1800);
    return () => clearTimeout(timeout);
  }, [savedTray]);
  const [scanningGrowth, setScanningGrowth] = useState(false);
  const [paused, setPaused] = useState(false);
  const [existingReport, setExistingReport] = useState(false);
  const [attachmentId, setAttachmentId] = useState<number | null>(null);
  const active = scan?.sessions[0];
  const latest = overview?.trays.find(
    (item) => Number(item.tray_id) === Number(scan?.tray.tray_id)
  )?.growth_status;
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active')
        void checkPermission().catch(() => setError('Không đọc được quyền camera.'));
    });
    return () => listener.remove();
  }, [checkPermission]);

  async function work(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa thực hiện được. Vui lòng thử lại.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function resetForm() {
    setAction(null);
    setIssueId(null);
    setPhotos([]);
    setQuestion(null);
    setTitle('');
    setType('DISEASE');
    setSeverity('MEDIUM');
    setNotes('');
    setTrayCondition(DEFAULT_TRAY_CONDITION);
    setMushroomCondition(DEFAULT_MUSHROOM_CONDITION);
    setStage(null);
    setExistingReport(false);
    setAttachmentId(null);
    setError('');
  }
  function restart() {
    resetForm();
    setScan(null);
    setOverview(null);
    setNotice('');
    setPaused(false);
    scanned.current = false;
  }
  async function read(data: string) {
    if (scanned.current || lock.current) return;
    scanned.current = true;
    setPaused(true);
    await work(async () => {
      const result = await trayQr.scan(data);
      const current = result.sessions[0];
      if (initialAction === 'sanitation') {
        if (expectedTrayId == null || Number(result.tray.tray_id) !== Number(expectedTrayId)) {
          throw new Error(`Không đúng khay. Bạn đã quét ${result.tray.tray_code}. Hãy quét QR của khay ${expectedTrayCode ?? expectedTrayId}.`);
        }
        const cleanedTray = await trayQr.sanitize(data);
        setScan({ ...result, tray: cleanedTray });
        setNotice('Đã xác nhận vệ sinh khay ' + cleanedTray.tray_code + '.');
        onSuccess();
        return;
      }
      if (
        (expectedTrayId && Number(result.tray.tray_id) !== Number(expectedTrayId)) ||
        (session && Number(current?.session_id) !== Number(session.session_id)) ||
        (initialSessionTrayId && Number(current?.session_tray_id) !== Number(initialSessionTrayId))
      ) {
        throw new Error('Mã QR không khớp với khay hoặc phiên đang mở.');
      }
      if (scanningGrowth) {
        if (!current || current.status !== 'CULTIVATING')
          throw new Error('Khay này không có phiên đang trồng. Hãy quét khay khác.');
        setToken(data);
        setScan(result);
        setScanningGrowth(false);
        await saveGrowth(result, data);
        return;
      }
      if (initialAction === 'issue' && !current) {
        throw new Error('Khay này chưa có hoạt động nuôi trồng để báo sự cố. Hãy quét lại đúng khay.');
      }
      const progress = current
        ? await trayQr.overview(current.session_id).catch(() => {
            setNotice('Chưa tải được giai đoạn gần nhất.');
            return null;
          })
        : null;
      setToken(data);
      setOverview(progress);
      setScan(result);
      if (initialAction === 'issue' && current) setAction('issue');
    });
  }
  async function selectPhotos(camera: boolean) {
    await work(async () => {
      const access = camera ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
      if (!access.granted) {
        setError('Cần quyền camera để chụp ảnh.');
        return;
      }
      const result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: true,
            selectionLimit: MAX_PHOTOS - photos.length,
            quality: 0.8,
          });
      if (!result.canceled) setPhotos((prev) => [...prev, ...result.assets].slice(0, MAX_PHOTOS));
    });
  }
  function finishGrowth(result: TrayScan, savedStage: GrowthStage) {
    restart();
    setToken('');
    setAction('growth');
    setStage(savedStage);
    showNextTrayControls.current = true;
    setSavedTray(result.tray.tray_code);
    onSuccess();
  }
  async function saveGrowth(scan: TrayScan, qrToken: string) {
    const active = scan.sessions[0];
    if (!stage || !active) return;
    const fields = {
      qr_token: qrToken,
      growth_status: stage,
      notes,
      trayCondition,
      mushroomCondition,
    };
    if (!existingReport) {
      try {
        await trayQr.growth(fields, photos);
        finishGrowth(scan, stage);
        return;
      } catch (err) {
        if (!(
          err instanceof AppError &&
          (err.code === 'DUPLICATE_DAILY_INSPECTION' || /already been recorded/.test(err.message))
        ))
          throw err;
        setExistingReport(true);
      }
    }
    let id = attachmentId;
    if (!id) {
      await trayQr.growth(fields, []);
      setNotice('Đã lưu giai đoạn. Đang bổ sung ảnh vào biên bản.');
      const progress = await trayQr.overview(active.session_id);
      const updated = progress.trays.find((t) => Number(t.tray_id) === Number(scan.tray.tray_id));
      const history = await cultivationRepository.getTrayDailyInspectionHistory(
        active.session_id,
        active.session_tray_id
      );
      const matches = history.inspections.filter(
        (i) =>
          updated?.last_inspection_at &&
          new Date(i.inspectionDate).getTime() === new Date(updated.last_inspection_at).getTime()
      );
      if (matches.length !== 1 || updated?.growth_status !== stage)
        throw new Error('Đã lưu giai đoạn. Chưa xác định được biên bản để bổ sung ảnh.');
      id = matches[0].inspectionId;
      setAttachmentId(id);
    }
    for (const image of photos) {
      await trayQr.attachPhoto(id, image);
      setPhotos((prev) => prev.slice(1));
    }
    finishGrowth(scan, stage);
  }
  async function submit() {
    await work(async () => {
      if (!active || !scan) return;
      if (action === 'issue') {
        let id = issueId;
        if (!id) {
          const issue = await trayQr.issue(
            { qr_token: token, issue_type: type, severity, title, description: notes },
            photos
          );
          id = issue.issue_id;
          setIssueId(id);
        }
        try {
          await operatorConsultationRepository.requestForQrIssue(id, (question ?? notes).trim());
        } catch {
          throw new Error('Đã lưu sự cố #' + id + '. Kiểm tra kết nối và gửi lại yêu cầu tư vấn.');
        }
        setNotice('Đã gửi yêu cầu tư vấn cho chuyên gia.');
      }
      resetForm();
      onSuccess();
      setOverview(await trayQr.overview(active.session_id));
      setScan(await trayQr.scan(token));
    });
  }
  const lockedForm = busy || !!issueId || !!attachmentId || (action === 'growth' && !!scan);
  function goBack() {
    if (lock.current) return;
    if (scanningGrowth) {
      setScanningGrowth(false);
      setPaused(false);
      setError('');
      scanned.current = false;
    } else if (scan && action === 'issue' && !issueId && initialAction !== 'issue') {
      resetForm();
    } else {
      onClose();
    }
  }
  const headerTitle = initialAction === 'sanitation' ? 'Quét QR vệ sinh khay'
    : scanningGrowth ? 'Quét QR khay'
    : action === 'growth' ? 'Cập nhật tiến độ'
    : action === 'issue' ? 'Báo cáo sự cố'
    : scan ? 'Khay ' + scan.tray.tray_code : 'Quét QR khay';
  return (
    <AppModal visible statusBarTranslucent presentationStyle="fullScreen" animationType="slide" onRequestClose={goBack}>
      <SafeAreaView style={styles.page} edges={['left', 'right', 'bottom']}>
        <AppHeader title={headerTitle} subtitle={action && scan ? 'Khay ' + scan.tray.tray_code : undefined}
          showBack backDisabled={busy} onBack={goBack} />
        <ScrollView
          ref={scrollView}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.body}
          onContentSizeChange={() => {
            if (showNextTrayControls.current) {
              showNextTrayControls.current = false;
              scrollView.current?.scrollToEnd({ animated: false });
            }
          }}
        >
          {!scan && (action !== 'growth' || scanningGrowth) && (
            <>
              <AppText>
                {initialAction === 'sanitation'
                  ? `Quét QR của khay ${expectedTrayCode ?? expectedTrayId} để xác nhận đã vệ sinh.`
                  : scanningGrowth && stage
                  ? 'Quét khay để ghi nhận: ' + GROWTH_STAGE_LABELS[stage]
                  : 'Đưa tem QR trên khay vào khung camera.'}
              </AppText>
              {permission?.granted && !paused ? (
                <View style={styles.camera}>
                  <CameraView
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={({ data }) => void read(data)}
                    onMountError={() => {
                      setPaused(true);
                      setError('Không mở được camera. Vui lòng thử lại.');
                    }}
                  />
                  <View pointerEvents="none" style={styles.frame} />
                </View>
              ) : null}
              {permission && !permission.granted && (
                <AppButton
                  title={permission.canAskAgain ? 'Cho phép dùng camera' : 'Mở cài đặt camera'}
                  onPress={() => {
                    if (permission.canAskAgain) void ask();
                    else void Linking.openSettings();
                  }}
                />
              )}
              {paused && !busy && (
                <AppButton
                  title="Quét lại"
                  onPress={() => {
                    setPaused(false);
                    setError('');
                    scanned.current = false;
                  }}
                />
              )}
            </>
          )}
          {scan && (
            <AppCard variant="outlined">
              <AppText weight="bold">
                {active
                  ? active.mushroom_name + ' · Phiên #' + active.session_id
                  : 'Khay chưa gắn phiên trồng'}
              </AppText>
              <AppText>
                {latest
                  ? GROWTH_STAGE_LABELS[latest]
                  : scan.tray.status === 'MAINTENANCE'
                    ? 'Chờ vệ sinh'
                    : active
                      ? overview
                        ? 'Chưa ghi giai đoạn'
                        : 'Đang canh tác'
                      : 'Khay trống'}
              </AppText>
              {active?.harvest_status === 'HARVEST_READY' && (
                <AppText color={theme.colors.success.dark}>Sẵn sàng thu hoạch</AppText>
              )}
            </AppCard>
          )}
          {!!notice && (
            <AppText weight="bold" color={theme.colors.success.dark}>
              {notice}
            </AppText>
          )}
          {scan && !action && (
            <>
              {active && (
                <AppButton
                  title="Báo cáo sự cố"
                  variant="outline"
                  disabled={busy}
                  onPress={() => {
                    resetForm();
                    setNotice('');
                    setAction('issue');
                  }}
                />
              )}
              {!active && scan.tray.status === 'MAINTENANCE' && (
                <AppButton
                  title="Xác nhận đã vệ sinh"
                  disabled={busy}
                  onPress={() =>
                    AppAlert.alert(
                      'Hoàn tất vệ sinh',
                      'Trả khay ' + scan.tray.tray_code + ' về trạng thái sẵn sàng?',
                      [
                        { text: 'Quay lại', style: 'cancel' },
                        {
                          text: 'Xác nhận',
                          onPress: () =>
                            void work(async () => {
                              await trayQr.sanitize(token);
                              setNotice('Đã xác nhận vệ sinh khay.');
                              onSuccess();
                              setScan(await trayQr.scan(token));
                            }),
                        },
                      ]
                    )
                  }
                />
              )}
              {!expectedTrayId && !session && (
                <AppButton
                  title="Quét khay tiếp theo"
                  disabled={busy}
                  variant="ghost"
                  onPress={() => {
                    restart();
                    if (initialAction === 'growth') setAction('growth');
                  }}
                />
              )}
            </>
          )}
          {action && !scanningGrowth && (
            <>
              {action === 'growth' ? (
                <>
                  <AppText weight="bold">Giai đoạn sinh trưởng</AppText>
                  <View accessibilityRole="radiogroup" accessibilityLabel="Giai đoạn sinh trưởng" style={styles.stageGrid}>
                    {STAGE_ROWS.map((row) => (
                      <View key={row[0]} style={styles.stageRow}>
                        {row.map((key) => {
                          const selected = stage === key;
                          const label = GROWTH_STAGE_LABELS[key];
                          return (
                            <Pressable
                              key={key}
                              accessibilityRole="radio"
                              accessibilityLabel={label}
                              accessibilityState={{ checked: selected, disabled: lockedForm }}
                              disabled={lockedForm}
                              onPress={() => setStage(key)}
                              style={({ pressed }) => [
                                styles.stageOption,
                                selected && styles.stageSelected,
                                (pressed || lockedForm) && styles.stageMuted,
                              ]}
                            >
                              <AppText variant="bodySmall" weight="bold" style={{ textAlign: 'center' }}>{label}</AppText>
                              {selected && <Ionicons name="checkmark-circle" size={16} color={theme.colors.primary[700]} style={styles.stageCheck} />}
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                  <AppInput
                    label="Tình trạng khay"
                    editable={!lockedForm}
                    value={trayCondition}
                    onChangeText={setTrayCondition}
                    selectTextOnFocus
                    maxLength={500}
                  />
                  <AppInput
                    label="Tình trạng nấm"
                    editable={!lockedForm}
                    value={mushroomCondition}
                    onChangeText={setMushroomCondition}
                    selectTextOnFocus
                    maxLength={500}
                  />
                </>
              ) : (
                <>
                  <AppInput
                    label="Tiêu đề sự cố"
                    editable={!lockedForm}
                    value={title}
                    onChangeText={setTitle}
                    maxLength={255}
                  />
                  <AppText weight="bold">Loại sự cố</AppText>
                  <View style={styles.row}>
                    {Object.entries({
                      DISEASE: 'Bệnh nấm',
                      CONTAMINATION: 'Nhiễm tạp',
                      QUALITY_FAILURE: 'Chất lượng',
                      DAMAGE: 'Hư hại',
                      OTHER: 'Khác',
                    }).map(([key, label]) => (
                      <AppButton
                        key={key}
                        size="sm"
                        title={label}
                        variant={type === key ? 'primary' : 'outline'}
                        disabled={lockedForm}
                        onPress={() => setType(key)}
                      />
                    ))}
                  </View>
                  <AppText weight="bold">Mức độ</AppText>
                  <View style={styles.row}>
                    {Object.entries({ LOW: 'Nhẹ', MEDIUM: 'Vừa', HIGH: 'Nghiêm trọng' }).map(
                      ([key, label]) => (
                        <AppButton
                          key={key}
                          title={label}
                          disabled={lockedForm}
                          variant={severity === key ? 'primary' : 'outline'}
                          onPress={() => setSeverity(key)}
                        />
                      )
                    )}
                  </View>
                </>
              )}
              <AppInput
                multiline
                label={action === 'growth' ? 'Ghi chú (không bắt buộc)' : 'Mô tả sự cố'}
                value={notes}
                editable={!lockedForm}
                onChangeText={setNotes}
                maxLength={action === 'growth' ? 1000 : 5000}
              />
              {action === 'issue' && (
                <AppInput
                  label="Câu hỏi cho chuyên gia"
                  value={question ?? notes}
                  editable={!busy}
                  onChangeText={setQuestion}
                  multiline
                />
              )}
              <View style={styles.photoHeader}>
                <AppText variant="bodyMedium" weight="600">Hình ảnh kiểm tra</AppText>
                <AppText variant="bodySmall" color={theme.colors.text.secondary}>{photos.length}/{MAX_PHOTOS} ảnh</AppText>
              </View>
              {photos.length > 0 && <View style={styles.row}>
                {photos.map((p, i) => (
                  <View key={p.uri + i}>
                    <Image source={{ uri: p.uri }} style={styles.photo} />
                    <AppButton
                      title="Bỏ ảnh"
                      size="sm"
                      variant="ghost"
                      disabled={lockedForm}
                      onPress={() => setPhotos((prev) => prev.filter((_, index) => index !== i))}
                    />
                  </View>
                ))}
              </View>}
              <View style={cultivationActionStyles.row}>
                <CultivationAction title="Chụp ảnh" icon="camera-outline" variant="secondary" layout="tile"
                  disabled={lockedForm || photos.length >= MAX_PHOTOS} onPress={() => void selectPhotos(true)} />
                <CultivationAction title="Thư viện ảnh" icon="image-outline" variant="outlined" layout="tile"
                  disabled={lockedForm || photos.length >= MAX_PHOTOS} onPress={() => void selectPhotos(false)} />
              </View>
              <CultivationAction
                title={
                  action === 'issue'
                    ? issueId
                      ? 'Gửi lại yêu cầu tư vấn'
                      : 'Gửi cho chuyên gia'
                    : scan
                      ? 'Thử lại với khay này'
                      : 'Quét QR để cập nhật'
                }
                loading={busy}
                disabled={
                  busy ||
                  (action === 'growth'
                    ? !stage
                    : !title.trim() || !type.trim() || !notes.trim() || !(question ?? notes).trim())
                }
                onPress={() => {
                  if (action === 'issue') return void submit();
                  if (scan) return void work(() => saveGrowth(scan, token));
                  setSavedTray('');
                  setScanningGrowth(true);
                  if (permission?.canAskAgain && !permission.granted) void ask();
                }}
              />
            </>
          )}
          {busy && !action && <ActivityIndicator />}
          {!!error && <AppText color={theme.colors.error.dark}>{error}</AppText>}
        </ScrollView>
        {!!savedTray && (
          <View pointerEvents="none" style={styles.confirmationOverlay}>
            <View accessibilityLiveRegion="polite" style={styles.confirmation}>
              <Ionicons name="checkmark-circle" size={28} color={theme.colors.success.dark} />
              <AppText weight="bold">Đã cập nhật khay {savedTray}</AppText>
            </View>
          </View>
        )}
      </SafeAreaView>
    </AppModal>
  );
}
const styles = StyleSheet.create({
  photoHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  page: { flex: 1, backgroundColor: theme.colors.background.default },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  confirmationOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  confirmation: {
    alignItems: 'center', gap: 8, padding: 18, borderRadius: 14, elevation: 5,
    backgroundColor: theme.colors.background.paper, borderWidth: 1, borderColor: theme.colors.success.dark,
  },
  stageGrid: { gap: 8 },
  stageRow: { flexDirection: 'row', gap: 8 },
  stageOption: {
    flex: 1, minHeight: 80, paddingHorizontal: 16, paddingVertical: 22, justifyContent: 'center',
    borderRadius: 10, borderWidth: 1, borderColor: theme.colors.neutral[300],
    backgroundColor: theme.colors.neutral[0],
  },
  stageCheck: { position: 'absolute', top: 5, right: 6 },
  stageSelected: { backgroundColor: theme.colors.primary[50], borderColor: theme.colors.primary[700] },
  stageMuted: { opacity: 0.65 },
  camera: {
    height: 310,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: { width: 200, height: 200, borderRadius: 16, borderWidth: 2, borderColor: 'white' },
  photo: { width: 92, height: 92, borderRadius: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
