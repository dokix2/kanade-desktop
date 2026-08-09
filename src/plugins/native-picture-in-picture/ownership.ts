export type NativePipOwnershipAction = Readonly<{
  changed: boolean;
  start: boolean;
  stop: boolean;
  exitPictureInPicture: boolean;
  publish: boolean;
}>;

export function nativePipOwnershipTransition(
  currentOwner: boolean,
  nextOwner: boolean,
  pictureInPictureActive: boolean,
): NativePipOwnershipAction {
  if (currentOwner === nextOwner) {
    return {
      changed: false,
      start: false,
      stop: false,
      exitPictureInPicture: false,
      publish: false,
    };
  }
  if (nextOwner) {
    return {
      changed: true,
      start: true,
      stop: false,
      exitPictureInPicture: false,
      publish: true,
    };
  }
  return {
    changed: true,
    start: false,
    stop: true,
    exitPictureInPicture: pictureInPictureActive,
    publish: false,
  };
}
