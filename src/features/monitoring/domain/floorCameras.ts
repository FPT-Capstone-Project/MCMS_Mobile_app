// Camera IDs already assigned in the physical rack layout.
const floorCameras = [
  { floorNumber: 1, cameraId: '3' },
  { floorNumber: 2, cameraId: '2' },
] as const;

export interface CameraLocation {
  camera_id: number;
  camera_name: string;
  room_id: number;
  room_name: string;
  floor_id: number | null;
  floor_number: number | null;
}

export function cameraFloorNumber(camera: CameraLocation) {
  return camera.floor_number ?? floorCameras.find(item => Number(item.cameraId) === camera.camera_id)?.floorNumber;
}

export function cameraLocationLabel(camera: CameraLocation) {
  const floor = cameraFloorNumber(camera);
  return floor == null ? camera.room_name : `${camera.room_name} · Tầng ${floor}`;
}

export function findFloorCamera(cameras: CameraLocation[], roomId?: number, floorNumber?: number | null) {
  return cameras.find(camera => camera.room_id === roomId && floorNumber != null && cameraFloorNumber(camera) === floorNumber);
}
