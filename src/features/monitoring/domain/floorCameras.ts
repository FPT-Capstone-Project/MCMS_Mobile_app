// Camera IDs already assigned in the physical rack layout.
export const floorCameras = [
  { floorNumber: 1, cameraId: '3' },
  { floorNumber: 2, cameraId: '2' },
] as const;

export function getCameraIdForFloor(floorNumber?: number | null) {
  return floorCameras.find(camera => camera.floorNumber === floorNumber)?.cameraId;
}
