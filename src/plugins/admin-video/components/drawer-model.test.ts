import { describe, expect, it } from 'vitest';
import type { AdminVideoRecording } from '../types.js';
import {
  buildCreatePayload,
  buildEditCommit,
  getInitialLabels,
  hasDrawerChanges,
  isValidNewWork,
} from './drawer-model.js';

const editSeed: AdminVideoRecording = {
  id: 20,
  isOrigin: true,
  isMainVideo: false,
  displayTitle: '녹음 제목',
  originalTitle: 'Recording title',
  titles: [],
  artists: [{
    artistId: 2,
    displayName: '가수',
    originalName: 'Singer',
    role: null,
    isPublic: true,
  }],
  work: {
    id: 10,
    displayTitle: '작품 제목',
    originalTitle: 'Work title',
    titles: [],
    creators: [{
      artistId: 1,
      displayName: '작곡가',
      originalName: 'Composer',
      role: 'composer',
      isPublic: true,
    }],
  },
};

describe('video drawer model', () => {
  it('forces a newly-created recording to be its main video', () => {
    const recording = {
      kind: 'new' as const,
      isOrigin: true,
      titles: [],
      artists: [{ artistId: 2, role: null, isPublic: true }],
    };

    expect(buildCreatePayload({
      videoId: 'ABCdefGHIJK',
      work: { kind: 'existing', id: 10 },
      recording,
      isMainVideo: false,
    }).isMainVideo).toBe(true);
  });

  it('plans a reassign when work or recording selection changes', () => {
    const commit = buildEditCommit({
      videoId: 'ABCdefGHIJK',
      externalVideoId: 99,
      editSeed,
      work: { kind: 'existing', id: 11 },
      recording: { kind: 'existing', id: 21 },
      isMainVideo: false,
      workArtistsAfter: [],
      recordingArtistsAfter: [],
    });

    expect(commit).toEqual({
      kind: 'reassign',
      payload: {
        videoId: 'ABCdefGHIJK',
        oldRecordingId: 20,
        oldExternalVideoId: 99,
        register: {
          videoId: 'ABCdefGHIJK',
          work: { kind: 'existing', id: 11 },
          recording: { kind: 'existing', id: 21 },
          isMainVideo: false,
        },
      },
    });
  });

  it('plans in-place artist updates and promotion for an unchanged mapping', () => {
    const commit = buildEditCommit({
      videoId: 'ABCdefGHIJK',
      externalVideoId: 99,
      editSeed,
      work: { kind: 'existing', id: 10 },
      recording: { kind: 'existing', id: 20 },
      isMainVideo: true,
      workArtistsAfter: [{ artistId: 1, role: 'composer', isPublic: false }],
      recordingArtistsAfter: [{ artistId: 2, role: null, isPublic: true }],
    });

    expect(commit.kind).toBe('update');
    if (commit.kind !== 'update') throw new Error('expected update');
    expect(commit.payload.workArtistDiff?.ops).toEqual([
      { op: 'update', artistId: 1, role: 'composer', isPublic: false },
    ]);
    expect(commit.payload.recordingArtistDiff).toBeUndefined();
    expect(commit.payload.promoteMain).toEqual({ recordingId: 20, externalVideoId: 99 });
  });

  it('returns no-op when edit state is unchanged', () => {
    expect(buildEditCommit({
      videoId: 'ABCdefGHIJK',
      externalVideoId: 99,
      editSeed,
      work: { kind: 'existing', id: 10 },
      recording: { kind: 'existing', id: 20 },
      isMainVideo: false,
      workArtistsAfter: [{ artistId: 1, role: 'composer', isPublic: true }],
      recordingArtistsAfter: [{ artistId: 2, role: null, isPublic: true }],
    })).toEqual({ kind: 'none' });
  });

  it('uses server-resolved bilingual labels and validates new work titles', () => {
    expect(getInitialLabels(editSeed)).toEqual({
      work: '작품 제목',
      workOriginal: 'Work title',
      recording: '녹음 제목',
      recordingOriginal: 'Recording title',
    });
    expect(isValidNewWork({ kind: 'new', titles: [], artists: [] })).toBe(false);
    expect(isValidNewWork({
      kind: 'new',
      titles: [{ language: 'ko', title: '제목', isMain: true }],
      artists: [],
    })).toBe(true);
  });

  it('detects editable state changes independently from the Solid view', () => {
    const unchanged = {
      mode: 'edit' as const,
      editSeed,
      work: { kind: 'existing' as const, id: 10 },
      recording: { kind: 'existing' as const, id: 20 },
      isMainVideo: false,
      workArtistsAfter: [{ artistId: 1, role: 'composer', isPublic: true }],
      recordingArtistsAfter: [{ artistId: 2, role: null, isPublic: true }],
    };
    expect(hasDrawerChanges(unchanged)).toBe(false);
    expect(hasDrawerChanges({ ...unchanged, isMainVideo: true })).toBe(true);
  });
});
