import { IssueTypeSelect } from './IssueTypeSelect';
import { AppModal as Modal } from '../../../shared/components/feedback/AppDialog';
import React, { useEffect, useRef, useState } from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';
import { ConsultationPhotoPicker } from './ConsultationPhotoPicker';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AppButton, AppInput, AppText } from '../../../shared/components';
import { theme } from '../../../core/theme';
import { operatorConsultationRepository as repository } from '../data/repositories/operator-consultation-repository';
import type { ExpertIssue, ExpertRequestContext } from '../domain/entities/expert-consultation';

export function RequestExpertModal({
  context,
  onClose,
}: {
  context: ExpertRequestContext;
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<ImagePickerAsset | null>(null);
  const [severity, setSeverity] = useState('MEDIUM');
  const [issueType, setIssueType] = useState('DISEASE');
  const [otherType, setOtherType] = useState('');
  const submittedType = issueType === 'OTHER' ? otherType.trim() : issueType;
  const [issue, setIssue] = useState<ExpertIssue | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const check = async () => {
      setChecking(true);
      setError('');
      try {
        let page = 1;
        let totalPages = 1;
        do {
          const response = await repository.listIssues(page, undefined, context.sessionId);
          const existing = response.data.find(
            (item) =>
              item.status !== 'RESOLVED' &&
              (context.spawnInspectionId
                ? Number(item.spawn_inspection_id) === context.spawnInspectionId
                : Number(item.inspection_id) === context.inspectionId &&
                  Number(item.session_tray_id) === context.sessionTrayId)
          );
          if (existing) {
            if (active) setIssue(existing);
            break;
          }
          totalPages = response.pagination.totalPages;
          page += 1;
        } while (page <= totalPages);
      } catch {
        if (active)
          setError('Không kiểm tra được yêu cầu đã gửi. Vui lòng thử lại trước khi tạo mới.');
      } finally {
        if (active) setChecking(false);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [
    context.sessionId,
    context.inspectionId,
    context.spawnInspectionId,
    context.sessionTrayId,
    retry,
  ]);
  const openIssue = (id: number | string) => {
    onClose();
    router.push({ pathname: '/expert-support', params: { issueId: String(id) } });
  };
  const submit = async () => {
    if (lock.current || !question.trim() || (!issue && (!submittedType || !title.trim() || !description.trim()))) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const created =
        issue ||
        (await repository.createIssue({
          sessionTrayId: context.sessionTrayId,
          inspectionId: context.inspectionId,
          spawnInspectionId: context.spawnInspectionId,
          title: title.trim(),
          description: description.trim(),
          issueType: submittedType,
          severity,
        }));
      setIssue(created); // Retry a failed photo upload against the same issue.
      if (photo) {
        await repository.uploadIssuePhoto(created.issue_id, photo);
        setPhoto(null);
      }
      await repository.sendSavedIssue(created.issue_id, question.trim());
      openIssue(created.issue_id);
    } catch {
      setError(
        'Chưa hoàn tất báo cáo. Hãy kiểm tra sự cố đã lưu trước khi gửi lại.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="h3" weight="bold">
          Báo cáo sự cố
        </AppText>
        <AppText variant="bodySmall">
          {context.label} · {context.orderId != null ? `Đơn hàng #${context.orderId}` : 'Chưa xác định đơn hàng'}
        </AppText>
        <AppText variant="caption" color={theme.colors.text.secondary}>
          Mô tả dấu hiệu quan sát được và nhập câu hỏi để chuyên gia tiếp nhận.
        </AppText>
        {context.imageUrls.length > 0 && (
          <View>
            <AppText weight="semibold">Ảnh từ báo cáo kiểm tra</AppText>
            <ScrollView horizontal contentContainerStyle={styles.photos}>
              {context.imageUrls.map((uri, index) => (
                <Image key={index} source={{ uri }} style={styles.photo} />
              ))}
            </ScrollView>
          </View>
        )}
        {checking ? (
          <ActivityIndicator />
        ) : issue ? (
          <>
            <AppText variant="body">Đã có sự cố: {issue.title}</AppText>
            {issue.status === 'OPEN' && <>
              <AppInput label="Câu hỏi cho chuyên gia" value={question} onChangeText={setQuestion}
                multiline maxLength={5000} editable={!busy} />
              <AppButton title="Gửi yêu cầu tư vấn" loading={busy} disabled={!question.trim()} onPress={submit} />
            </>}
            <AppButton
              title="Mở chi tiết sự cố"
              onPress={() => openIssue(issue.issue_id)}
              disabled={busy}
            />
          </>
        ) : error ? (
          <AppButton title="Kiểm tra lại" onPress={() => setRetry((value) => value + 1)} />
        ) : (
          <>
            <AppInput
              label="Vấn đề cần hỗ trợ"
              value={title}
              onChangeText={setTitle}
              maxLength={255}
              placeholder="Ví dụ: Nấm xuất hiện đốm bất thường"
            />
            <IssueTypeSelect value={issueType} onChange={setIssueType} other={otherType}
              onChangeOther={setOtherType} disabled={busy} />
            <AppText weight="semibold">Mức độ ảnh hưởng</AppText>
            <View style={styles.choices}>
              {[
                ['LOW', 'Nhẹ'],
                ['MEDIUM', 'Vừa'],
                ['HIGH', 'Nghiêm trọng'],
              ].map(([value, label]) => (
                <AppButton
                  key={value}
                  title={label}
                  size="sm"
                  variant={severity === value ? 'primary' : 'outline'}
                  onPress={() => setSeverity(value)}
                />
              ))}
            </View>
            <AppInput
              label="Dấu hiệu quan sát được"
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={5000}
              placeholder="Xuất hiện từ khi nào, phạm vi ảnh hưởng, đã xử lý gì..."
            />
            <AppInput label="Câu hỏi cho chuyên gia" value={question} onChangeText={setQuestion}
              multiline maxLength={5000} editable={!busy} />
            <ConsultationPhotoPicker photo={photo} onChange={setPhoto} disabled={busy} />
            <AppButton
              title="Gửi yêu cầu tư vấn"
              loading={busy}
              disabled={!submittedType || !title.trim() || !description.trim() || !question.trim()}
              onPress={submit}
            />
          </>
        )}
        {!!error && <AppText color={theme.colors.error.dark}>{error}</AppText>}
        <AppButton title="Đóng" variant="ghost" disabled={busy} onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  content: { padding: 24, paddingTop: 56, paddingBottom: 48, gap: 16 },
  photo: { width: 92, height: 92, borderRadius: 10 },
  photos: { gap: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
