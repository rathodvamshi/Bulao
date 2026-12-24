import type { ImagePickerAsset } from 'expo-image-picker';
import {
  api,
  ApiError,
  getCurrentAuthToken,
  hasAuthTokenGetter,
  subscribeAuthTokenChange,
} from './client';
import { fetchWithTimeout } from './network';

export type UploadedImage = {
  id: string;
  ownerId: string;
  thumbnailUrl: string;
  mediumUrl: string;
  fullUrl: string;
};

export type UploadImageOptions = {
  expectedToken?: string | null;
  expectedUserId?: string | null;
  signal?: AbortSignal;
  isTargetValid?: () => boolean;
};

// All current/future user image pickers use this path. Do not save a device URI
// to a profile or service: return only after Cloudinary verification + D1 commit.
export async function uploadImage(
  photo: ImagePickerAsset,
  purpose: 'profile' | 'service' | 'organization_logo' | 'organization_cover',
  options?: UploadImageOptions,
): Promise<UploadedImage> {
  const mimeType = photo.mimeType ?? 'image/jpeg';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    throw new Error('Choose a JPG, PNG or WebP image.');
  }
  const isWebBrowser =
    typeof document !== 'undefined' &&
    !(typeof navigator !== 'undefined' && navigator.product === 'ReactNative');
  const blob = isWebBrowser
    ? await fetch(photo.uri).then((r) => r.blob())
    : undefined;
  const bytes = photo.fileSize ?? blob?.size;
  if (!bytes || bytes > 5 * 1024 * 1024) {
    throw new Error('Choose a photo smaller than 5 MB with a readable file size.');
  }

  const capturedToken =
    options?.expectedToken !== undefined
      ? options.expectedToken
      : getCurrentAuthToken();
  const shouldVerifyActiveGetter = hasAuthTokenGetter() || capturedToken !== null;
  if (!capturedToken) {
    throw new ApiError(
      'Please sign in to upload photos.',
      'UNAUTHORIZED',
      undefined,
      undefined,
      401,
    );
  }

  if (options?.signal?.aborted) {
    throw new ApiError('Photo upload was cancelled.', 'REQUEST_CANCELLED');
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const unsubscribeAuth = subscribeAuthTokenChange(() => {
    const activeToken = getCurrentAuthToken();
    if (
      (shouldVerifyActiveGetter && activeToken !== capturedToken) ||
      (options?.isTargetValid && !options.isTargetValid())
    ) {
      controller.abort();
    }
  });

  const assertActiveOwnership = () => {
    if (options?.signal?.aborted || controller.signal.aborted) {
      throw new ApiError('Photo upload was cancelled.', 'REQUEST_CANCELLED');
    }
    if (shouldVerifyActiveGetter && getCurrentAuthToken() !== capturedToken) {
      controller.abort();
      throw new ApiError(
        'Account changed during upload. Please try again.',
        'SESSION_CHANGED',
      );
    }
    if (options?.isTargetValid && !options.isTargetValid()) {
      controller.abort();
      throw new ApiError(
        'Selected profile changed during upload. Please try again.',
        'TARGET_CHANGED',
      );
    }
  };

  try {
    assertActiveOwnership();

    const signed = await api<{ url: string; fields: Record<string, string> }>(
      '/images/authorize',
      { mimeType, bytes },
      'POST',
      capturedToken,
      { signal: controller.signal },
    );

    assertActiveOwnership();

    const body = new FormData();
    for (const [key, value] of Object.entries(signed.fields)) {
      body.append(key, value);
    }
    if (blob) {
      body.append('file', blob, photo.fileName ?? 'photo.jpg');
    } else {
      body.append(
        'file',
        {
          uri: photo.uri,
          name: photo.fileName ?? 'photo.jpg',
          type: mimeType,
        } as unknown as Blob,
      );
    }

    const response = await fetchWithTimeout(
      signed.url,
      { method: 'POST', body },
      60000,
      controller.signal,
    );
    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      let detail = '';
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } };
        detail = parsed?.error?.message || '';
      } catch {
        detail = raw.slice(0, 120);
      }
      if (__DEV__) {
        console.warn(
          `[uploadImage] Cloudinary upload failed (${response.status}): ${detail || raw}`,
        );
      }
      throw new Error(
        detail
          ? `Photo upload failed: ${detail}`
          : `Photo upload failed (${response.status}). Please retry.`,
      );
    }

    assertActiveOwnership();

    const uploaded = (await response.json().catch(() => null)) as {
      public_id?: string;
      version?: number;
      format?: string;
      bytes?: number;
      signature?: string;
    } | null;
    const proof =
      uploaded?.version &&
      uploaded?.format &&
      uploaded?.bytes &&
      uploaded?.signature
        ? {
            version: uploaded.version,
            format: uploaded.format,
            bytes: uploaded.bytes,
            signature: uploaded.signature,
          }
        : undefined;

    const confirmed = await api<UploadedImage>(
      '/images/confirm',
      {
        assetId: uploaded?.public_id || signed.fields.public_id,
        purpose,
        ...(proof ? { proof } : {}),
      },
      'POST',
      capturedToken,
      { signal: controller.signal },
    );

    assertActiveOwnership();
    if (
      options?.expectedUserId &&
      confirmed.ownerId &&
      confirmed.ownerId !== options.expectedUserId
    ) {
      throw new ApiError(
        'Account changed during upload. Please try again.',
        'SESSION_CHANGED',
      );
    }
    return confirmed;
  } finally {
    unsubscribeAuth();
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}
