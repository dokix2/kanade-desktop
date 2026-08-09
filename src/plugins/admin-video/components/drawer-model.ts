import type {
  ArtistCreditInput,
  NewArtistInput,
  RecordingSelection,
  RegisterVideoPayload,
  WorkSelection,
} from '../../../admin/types.js';
import { computeArtistDiff, type ArtistCreditSnapshot } from '../diff.js';
import type { AdminVideoRecording, AdminVideoTitle } from '../types.js';
import type { ReassignVideoPayload, UpdateVideoPayload } from '../update.js';
import type { ArtistCreditRow } from './ArtistCreditsSection.js';

export type DrawerCredit =
  | ArtistCreditInput
  | {
      newArtist: NewArtistInput;
      role: string | null;
      isPublic: boolean;
      tempId?: string;
    };

export interface DraftData {
  work: WorkSelection | null;
  recording: RecordingSelection | null;
  isMainVideo: boolean;
  workArtistsAfter: DrawerCredit[];
  recordingArtistsAfter: DrawerCredit[];
  workCreateArtistRows?: ArtistCreditRow[];
  workEditArtistRows?: ArtistCreditRow[];
  recordingCreateArtistRows?: ArtistCreditRow[];
  recordingEditArtistRows?: ArtistCreditRow[];
}

export interface DrawerEditState {
  videoId: string;
  externalVideoId: number | undefined;
  editSeed: AdminVideoRecording;
  work: WorkSelection;
  recording: RecordingSelection;
  isMainVideo: boolean;
  workArtistsAfter: DrawerCredit[];
  recordingArtistsAfter: DrawerCredit[];
}

export type DrawerEditCommit =
  | { kind: 'reassign'; payload: ReassignVideoPayload }
  | { kind: 'update'; payload: UpdateVideoPayload }
  | { kind: 'none' }
  | { kind: 'error'; message: string };

export function buildCreatePayload(input: {
  videoId: string;
  work: WorkSelection;
  recording: RecordingSelection;
  isMainVideo: boolean;
}): RegisterVideoPayload {
  return {
    ...input,
    isMainVideo: input.recording.kind === 'new' ? true : input.isMainVideo,
  };
}

export function buildEditCommit(state: DrawerEditState): DrawerEditCommit {
  const mappingUnchanged =
    state.work.kind === 'existing'
    && state.work.id === state.editSeed.work.id
    && state.recording.kind === 'existing'
    && state.recording.id === state.editSeed.id;

  if (!mappingUnchanged) {
    if (state.externalVideoId == null) {
      return { kind: 'error', message: 'externalVideoId unknown' };
    }
    return {
      kind: 'reassign',
      payload: {
        videoId: state.videoId,
        oldRecordingId: state.editSeed.id,
        oldExternalVideoId: state.externalVideoId,
        register: buildCreatePayload({
          videoId: state.videoId,
          work: state.work,
          recording: state.recording,
          isMainVideo: state.isMainVideo,
        }),
      },
    };
  }

  const payload: UpdateVideoPayload = { videoId: state.videoId };
  const workOps = computeArtistDiff(
    artistSnapshots(state.editSeed.work.creators),
    state.workArtistsAfter,
  );
  if (workOps.length > 0) {
    payload.workArtistDiff = { workId: state.editSeed.work.id, ops: workOps };
  }
  const recordingOps = computeArtistDiff(
    artistSnapshots(state.editSeed.artists),
    state.recordingArtistsAfter,
  );
  if (recordingOps.length > 0) {
    payload.recordingArtistDiff = { recordingId: state.editSeed.id, ops: recordingOps };
  }
  if (!state.editSeed.isMainVideo && state.isMainVideo && state.externalVideoId != null) {
    payload.promoteMain = {
      recordingId: state.editSeed.id,
      externalVideoId: state.externalVideoId,
    };
  }

  if (!payload.workArtistDiff && !payload.recordingArtistDiff && !payload.promoteMain) {
    return { kind: 'none' };
  }
  return { kind: 'update', payload };
}

export function artistSnapshots(
  artists: Array<{ artistId: number; role: string | null; isPublic: boolean }>,
): ArtistCreditSnapshot[] {
  return artists.map((artist) => ({
    artistId: artist.artistId,
    role: artist.role ?? null,
    isPublic: !!artist.isPublic,
  }));
}

export function isValidNewWork(work: WorkSelection | null): boolean {
  if (!work || work.kind !== 'new') return true;
  return work.titles.length > 0 && work.titles.filter((title) => title.isMain).length === 1;
}

export function hasDrawerChanges(state: {
  mode: 'create' | 'edit';
  editSeed: AdminVideoRecording | null | undefined;
  work: WorkSelection | null;
  recording: RecordingSelection | null;
  isMainVideo: boolean;
  workArtistsAfter: DrawerCredit[];
  recordingArtistsAfter: DrawerCredit[];
}): boolean {
  if (state.mode === 'create') {
    return state.work !== null
      || state.recording !== null
      || state.workArtistsAfter.length > 0
      || state.recordingArtistsAfter.length > 0;
  }
  if (!state.editSeed) return false;
  if (
    state.work?.kind !== 'existing'
    || state.work.id !== state.editSeed.work.id
    || state.recording?.kind !== 'existing'
    || state.recording.id !== state.editSeed.id
  ) return true;
  if (state.isMainVideo !== !!state.editSeed.isMainVideo) return true;
  if (
    computeArtistDiff(
      artistSnapshots(state.editSeed.work.creators),
      state.workArtistsAfter,
    ).length > 0
  ) return true;
  return computeArtistDiff(
    artistSnapshots(state.editSeed.artists),
    state.recordingArtistsAfter,
  ).length > 0;
}

export function getInitialLabels(editSeed: AdminVideoRecording | null | undefined): {
  work?: string;
  workOriginal?: string;
  recording?: string;
  recordingOriginal?: string;
} {
  if (!editSeed) return {};
  const work = editSeed.work.displayTitle
    ?? pickDisplayTitle(editSeed.work.titles, `Work #${editSeed.work.id}`);
  const workOriginal = editSeed.work.originalTitle
    ?? pickBilingualLabels(editSeed.work.titles, '').original;
  const recording = editSeed.displayTitle
    ?? pickDisplayTitle(editSeed.titles, work ?? `Recording #${editSeed.id}`);
  const recordingOriginal = editSeed.originalTitle
    ?? pickBilingualLabels(editSeed.titles, '').original
    ?? workOriginal;
  return { work, workOriginal, recording, recordingOriginal };
}

function pickDisplayTitle(titles: AdminVideoTitle[] | undefined, fallback: string): string {
  if (!titles || titles.length === 0) return fallback;
  const main = titles.find((title) => title.isMain) ?? titles[0];
  return main?.title || fallback;
}

function pickBilingualLabels(
  titles: AdminVideoTitle[] | undefined,
  fallback: string,
): { primary: string; original?: string } {
  if (!titles || titles.length === 0) return { primary: fallback };
  const main = titles.find((title) => title.isMain) ?? titles[0];
  const original = main?.title || fallback;
  const korean = titles.find((title) => title.language === 'ko')?.title;
  return { primary: korean ?? original, original: korean ? original : undefined };
}
