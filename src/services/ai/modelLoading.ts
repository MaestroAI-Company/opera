export type ModelLoadingStatus = { progress?: number } | null;

let current: ModelLoadingStatus = null;
const listeners = new Set<(status: ModelLoadingStatus) => void>();

export function getModelLoading(): ModelLoadingStatus {
  return current;
}

export function setModelLoading(status: ModelLoadingStatus): void {
  if (current?.progress === status?.progress && (current === null) === (status === null)) return;
  current = status;
  listeners.forEach((listener) => listener(current));
}

export function subscribeModelLoading(listener: (status: ModelLoadingStatus) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
